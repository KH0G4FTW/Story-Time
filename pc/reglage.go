package main

// Chargement réglé pour une seule personne et une seule carte graphique.
//
// LM Studio prépare par défaut quatre conversations en parallèle. Avec les modèles à fenêtre glissante
// (Gemma 4 par exemple), chacune réserve sa propre mémoire : la carte déborde dans la RAM et la vitesse
// tombe à un jeton par seconde. On demande donc une seule conversation, tout sur la carte, puis on mesure.

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"
)

const tooSlow = 8.0 // jetons par seconde

type fit struct {
	Asked   int     `json:"asked"`   // contexte demandé
	Context int     `json:"context"` // contexte retenu
	GPU     string  `json:"gpu"`     // "max" ou part placée sur la carte
	Speed   float64 `json:"speed"`
}

func (a *app) fit(key string) *fit {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.cfg.Fits[key]
}

func (a *app) setFit(key string, f *fit) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cfg.Fits == nil {
		a.cfg.Fits = map[string]*fit{}
	}
	if f == nil {
		delete(a.cfg.Fits, key)
	} else {
		a.cfg.Fits[key] = f
	}
	a.save()
}

// needsTuning : modèle chargé pour plusieurs conversations à la fois, et jamais réglé par nous.
func (a *app) needsTuning(m *lmModel) bool {
	return len(m.Loaded) > 0 && m.Loaded[0].Config.Parallel > 1 && a.fit(m.Key) == nil && findLMS() != ""
}

func (a *app) instance(key string) *lmInstance {
	ms, err := a.models()
	if err != nil {
		return nil
	}
	for _, m := range ms {
		if m.Key == key && len(m.Loaded) > 0 {
			return &m.Loaded[0]
		}
	}
	return nil
}

func (a *app) load1(key, gpu string, ctx int) error {
	if lms := findLMS(); lms != "" {
		out, err := runHidden(10*time.Minute, lms, "load", key, "--gpu", gpu, "--parallel", "1", "--context-length", fmt.Sprint(ctx), "-y")
		if err == nil && a.instance(key) != nil {
			return nil
		}
		log.Println("lms load:", err, out)
		_ = a.unloadAll()
	}
	return a.lm("POST", "/api/v1/models/load", map[string]any{"model": key, "context_length": ctx}, 10*time.Minute, nil)
}

func (a *app) loadTuned(m *lmModel, asked int) error {
	name := m.Name
	if name == "" {
		name = m.Key
	}
	if asked <= 0 {
		asked = 16384
	}
	if m.MaxContext > 0 && asked > m.MaxContext {
		asked = m.MaxContext
	}
	tries := []fit{{asked, asked, "max", 0}}
	if asked > 8192 {
		tries = append(tries, fit{asked, 8192, "max", 0})
	}
	tries = append(tries, fit{asked, min(asked, 8192), "0.85", 0})
	if f := a.fit(m.Key); f != nil && f.Asked == asked { // réglage déjà trouvé : pas de nouveau test
		tries = []fit{*f}
	}
	var best *fit
	for i := range tries {
		t := tries[i]
		a.setJob(func(j *job) { j.Stage, j.Text = "modele", "Libération de la mémoire" })
		if err := a.unloadAll(); err != nil {
			return err
		}
		a.setJob(func(j *job) {
			j.Text = "Chargement de " + name
			if i > 0 {
				j.Text = "Trop lent, essai d'un réglage plus léger"
			}
		})
		if err := a.load1(m.Key, t.GPU, t.Context); err != nil {
			if i+1 < len(tries) {
				log.Println("chargement:", err)
				continue
			}
			return err
		}
		if t.Speed > 0 {
			return nil
		}
		a.setJob(func(j *job) { j.Stage, j.Text = "test", "Test de vitesse" })
		t.Speed = a.measure(m.Key)
		log.Printf("réglage %s : contexte %d, carte %s, %.1f jetons/s", m.Key, t.Context, t.GPU, t.Speed)
		if t.Speed >= tooSlow {
			a.setFit(m.Key, &t)
			return nil
		}
		if best == nil || t.Speed > best.Speed*1.2 {
			b := t
			best = &b
		}
	}
	if best == nil {
		return nil
	}
	// Rien d'assez rapide : on garde le meilleur, et l'app explique quoi faire.
	if last := tries[len(tries)-1]; last.GPU != best.GPU || last.Context != best.Context {
		a.setJob(func(j *job) { j.Stage, j.Text = "modele", "Retour au meilleur réglage" })
		_ = a.unloadAll()
		if err := a.load1(m.Key, best.GPU, best.Context); err != nil {
			return err
		}
	}
	a.setFit(m.Key, best)
	return nil
}

// measure fait écrire quelques mots au modèle et compte les jetons par seconde.
func (a *app) measure(key string) float64 {
	id := key
	if i := a.instance(key); i != nil {
		id = i.ID
	}
	body, _ := json.Marshal(map[string]any{
		"model": id, "stream": true, "max_tokens": 48, "temperature": 0,
		"messages":             []map[string]string{{"role": "user", "content": "Écris les nombres de 1 à 60, séparés par des virgules."}},
		"chat_template_kwargs": map[string]bool{"enable_thinking": false},
	})
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, "POST", a.lmBase()+"/v1/chat/completions", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if t := a.lmToken(); t != "" {
		req.Header.Set("Authorization", "Bearer "+t)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		log.Println("test de vitesse:", err)
		return 0.1
	}
	defer res.Body.Close()
	var first, last time.Time
	n := 0
	sc := bufio.NewScanner(res.Body)
	sc.Buffer(nil, 1<<20)
	for sc.Scan() {
		l := sc.Text()
		if !strings.HasPrefix(l, "data:") || !(strings.Contains(l, `"content":"`) || strings.Contains(l, `"content": "`) || strings.Contains(l, `"reasoning`)) {
			continue
		}
		last = time.Now()
		if n++; n == 1 {
			first = last
		}
		if n > 4 && last.Sub(first) > 12*time.Second {
			break // déjà fixé : c'est lent
		}
	}
	if n < 3 {
		return 0.1
	}
	s := last.Sub(first).Seconds()
	if s < 0.001 {
		s = 0.001
	}
	return float64(n-1) / s
}
