package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"strconv"
	"strings"
	"time"
)

type manifest struct {
	PC struct {
		Version int    `json:"version"`
		URL     string `json:"url"`
		SHA256  string `json:"sha256"`
	} `json:"pc"`
}

func fetch(url string, max int64) ([]byte, error) {
	c := &http.Client{Timeout: 3 * time.Minute}
	r, err := c.Get(url)
	if err != nil {
		return nil, err
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return nil, errors.New(r.Status)
	}
	return io.ReadAll(io.LimitReader(r.Body, max))
}

// updateLoop cherche une nouvelle version au démarrage, puis toutes les six heures.
func (a *app) updateLoop(restart chan<- struct{}) {
	mine, _ := strconv.Atoi(Version)
	if mine == 0 || !a.cfg.AutoUpdate {
		return
	}
	releases := "https://github.com/" + repo + "/releases/"
	for {
		wait := 6 * time.Hour
		if err := func() error {
			b, err := fetch(releases+"latest/download/version.json", 1<<16)
			if err != nil {
				return err
			}
			var m manifest
			if err := json.Unmarshal(b, &m); err != nil {
				return err
			}
			if m.PC.Version <= mine {
				return nil
			}
			if a.getJob().Running || a.talking.Load() > 0 {
				return errors.New("occupé, nouvel essai plus tard")
			}
			if !strings.HasPrefix(m.PC.URL, releases) {
				return errors.New("adresse de mise à jour inattendue")
			}
			exe, err := fetch(m.PC.URL, 100<<20)
			if err != nil {
				return err
			}
			h := sha256.Sum256(exe)
			if hex.EncodeToString(h[:]) != m.PC.SHA256 {
				return errors.New("empreinte incorrecte, mise à jour ignorée")
			}
			me, err := os.Executable()
			if err != nil {
				return err
			}
			if err := os.WriteFile(me+".new", exe, 0o755); err != nil {
				return err
			}
			_ = os.Remove(me + ".old")
			if err := os.Rename(me, me+".old"); err != nil {
				return err
			}
			if err := os.Rename(me+".new", me); err != nil {
				_ = os.Rename(me+".old", me)
				return err
			}
			log.Println("mise à jour vers la version", m.PC.Version)
			restart <- struct{}{}
			return nil
		}(); err != nil {
			log.Println("mise à jour:", err)
			wait = 2 * time.Minute // au démarrage de Windows, le réseau n'est pas toujours prêt
		}
		select {
		case <-time.After(wait):
		case <-a.checkNow:
		}
	}
}
