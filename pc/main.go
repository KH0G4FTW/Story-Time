// Compagnon PC de Story Time.
// - ouvre un accès chiffré pour le téléphone (port 3335) ;
// - démarre LM Studio, charge ou télécharge un modèle, relaie les réponses ;
// - affiche une petite page locale (http://127.0.0.1:3336) avec le code de jumelage.
package main

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"log"
	"math/big"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// Version est remplacée à la compilation (-ldflags "-X main.Version=12").
var Version = "0"

const (
	repo       = "KH0G4FTW/Story-Time"
	phoneAddr  = ":3335"
	localAddr  = "127.0.0.1:3336"
	maxBackups = 10
)

//go:embed page.html
var pageHTML []byte

//go:embed logo.png
var logoPNG []byte

// ---------------------------------------------------------------- configuration

type device struct {
	Name  string `json:"name"`
	Hash  string `json:"hash"`
	Added string `json:"added"`
}

type config struct {
	Devices    []device `json:"devices"`
	LMPort     int      `json:"lm_port"`
	LMToken    string   `json:"lm_token,omitempty"`
	AutoUpdate bool     `json:"auto_update"`

	Fits map[string]*fit `json:"fits,omitempty"` // meilleur réglage trouvé pour chaque modèle
}

type app struct {
	mu       sync.Mutex
	dir      string
	cfg      config
	code     string
	codeAt   time.Time
	fails    int
	lockedTo time.Time

	jobMu sync.Mutex
	job   job

	lastUse atomic.Int64 // dernière demande du téléphone (secondes)
	talking atomic.Int32 // réponses en cours d'écriture

	checkNow chan struct{} // demande de vérifier les mises à jour sans attendre
}

type job struct {
	Running bool   `json:"running"`
	Stage   string `json:"stage"` // serveur, modele, telechargement, pret, erreur
	Text    string `json:"text"`
	Error   string `json:"error,omitempty"`
	Done    int64  `json:"done,omitempty"`
	Total   int64  `json:"total,omitempty"`
	Speed   int64  `json:"speed,omitempty"`
}

func dataDir() string {
	if d := os.Getenv("STORYTIME_DATA"); d != "" {
		return d
	}
	base, err := os.UserConfigDir()
	if v := os.Getenv("LOCALAPPDATA"); v != "" {
		base, err = v, nil
	}
	if err != nil {
		base = "."
	}
	return filepath.Join(base, "StoryTime")
}

func (a *app) load() {
	a.cfg = config{LMPort: 1234, AutoUpdate: true}
	b, err := os.ReadFile(filepath.Join(a.dir, "config.json"))
	if err == nil {
		_ = json.Unmarshal(b, &a.cfg)
	}
	if a.cfg.LMPort == 0 {
		a.cfg.LMPort = 1234
	}
}

// save suppose a.mu verrouillé.
func (a *app) save() {
	b, _ := json.MarshalIndent(a.cfg, "", "  ")
	tmp := filepath.Join(a.dir, "config.json.tmp")
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		log.Println("config:", err)
		return
	}
	if err := os.Rename(tmp, filepath.Join(a.dir, "config.json")); err != nil {
		log.Println("config:", err)
	}
}

func (a *app) lmBase() string {
	a.mu.Lock()
	defer a.mu.Unlock()
	return fmt.Sprintf("http://127.0.0.1:%d", a.cfg.LMPort)
}

func (a *app) lmToken() string {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.cfg.LMToken
}

// ---------------------------------------------------------------- jumelage

func randomDigits(n int) string {
	out := make([]byte, n)
	for i := range out {
		v, err := rand.Int(rand.Reader, big.NewInt(10))
		if err != nil {
			panic(err)
		}
		out[i] = byte('0' + v.Int64())
	}
	return string(out)
}

func (a *app) currentCode() string {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.code == "" || time.Since(a.codeAt) > 15*time.Minute {
		a.code, a.codeAt = randomDigits(6), time.Now()
	}
	return a.code
}

func hashToken(t string) string {
	h := sha256.Sum256([]byte(t))
	return hex.EncodeToString(h[:])
}

func isLAN(remote string) bool {
	host, _, err := net.SplitHostPort(remote)
	if err != nil {
		return false
	}
	ip := net.ParseIP(strings.Split(host, "%")[0])
	return ip != nil && (ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast())
}

func (a *app) pair(w http.ResponseWriter, r *http.Request) {
	// Le jumelage ne se fait que depuis la maison, même si le port est ouvert sur la box.
	if !isLAN(r.RemoteAddr) {
		fail(w, 403, "Le jumelage se fait uniquement sur le Wi-Fi de la maison.")
		return
	}
	var in struct{ Code, Device string }
	if !readJSON(w, r, &in) {
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if time.Now().Before(a.lockedTo) {
		fail(w, 429, "Trop d'essais. Attends une minute.")
		return
	}
	in.Code = strings.ReplaceAll(strings.TrimSpace(in.Code), " ", "")
	valid := a.code != "" && time.Since(a.codeAt) <= 15*time.Minute
	if !valid || subtle.ConstantTimeCompare([]byte(in.Code), []byte(a.code)) != 1 {
		a.fails++
		if a.fails >= 5 {
			a.fails, a.lockedTo, a.code = 0, time.Now().Add(time.Minute), ""
		}
		fail(w, 401, "Code incorrect. Regarde celui affiché sur ton PC.")
		return
	}
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		fail(w, 500, err.Error())
		return
	}
	token := hex.EncodeToString(raw)
	name := strings.TrimSpace(in.Device)
	if name == "" {
		name = "Téléphone"
	}
	if r := []rune(name); len(r) > 40 {
		name = string(r[:40])
	}
	a.cfg.Devices = append(a.cfg.Devices, device{name, hashToken(token), time.Now().Format("2006-01-02 15:04")})
	a.code, a.fails = "", 0
	a.save()
	host, _ := os.Hostname()
	reply(w, map[string]any{"token": token, "name": host, "mac": macs()})
}

func (a *app) auth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		t := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		h := hashToken(t)
		ok := false
		a.mu.Lock()
		for _, d := range a.cfg.Devices {
			if subtle.ConstantTimeCompare([]byte(d.Hash), []byte(h)) == 1 {
				ok = true
			}
		}
		a.mu.Unlock()
		if t == "" || !ok {
			fail(w, 401, "Téléphone non jumelé avec ce PC.")
			return
		}
		a.lastUse.Store(time.Now().Unix())
		next(w, r)
	}
}

// macs renvoie les adresses des cartes réseau actives, pour réveiller le PC à distance.
func macs() []string {
	out := []string{}
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagLoopback != 0 || len(i.HardwareAddr) != 6 {
			continue
		}
		addrs, _ := i.Addrs()
		for _, ad := range addrs {
			if n, ok := ad.(*net.IPNet); ok && n.IP.To4() != nil && n.IP.IsPrivate() {
				out = append(out, i.HardwareAddr.String())
				break
			}
		}
	}
	return out
}

func lanIPs() []string {
	out := []string{}
	ads, _ := net.InterfaceAddrs()
	for _, ad := range ads {
		if n, ok := ad.(*net.IPNet); ok && n.IP.To4() != nil && n.IP.IsPrivate() {
			out = append(out, n.IP.String())
		}
	}
	sort.Slice(out, func(i, j int) bool {
		return strings.HasPrefix(out[i], "192.168.1.") && !strings.HasPrefix(out[j], "192.168.1.")
	})
	return out
}

// ---------------------------------------------------------------- LM Studio

type lmInstance struct {
	ID     string `json:"id"`
	Config struct {
		Context  int `json:"context_length"`
		Parallel int `json:"parallel"`
	} `json:"config"`
}
type lmModel struct {
	Type       string       `json:"type"`
	Key        string       `json:"key"`
	Name       string       `json:"display_name"`
	Size       int64        `json:"size_bytes"`
	Params     string       `json:"params_string"`
	MaxContext int          `json:"max_context_length"`
	Loaded     []lmInstance `json:"loaded_instances"`
	Quant      *struct {
		Name string `json:"name"`
	} `json:"quantization"`
}

func (a *app) lm(method, path string, body any, timeout time.Duration, out any) error {
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, a.lmBase()+path, rd)
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if t := a.lmToken(); t != "" {
		req.Header.Set("Authorization", "Bearer "+t)
	}
	res, err := (&http.Client{Timeout: timeout}).Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(res.Body, 8<<20))
	if res.StatusCode >= 300 {
		return errors.New(lmError(b, res.StatusCode))
	}
	if out != nil {
		return json.Unmarshal(b, out)
	}
	return nil
}

func lmError(b []byte, status int) string {
	var e struct {
		Error json.RawMessage `json:"error"`
	}
	if json.Unmarshal(b, &e) == nil && len(e.Error) > 0 {
		var o struct {
			Message string `json:"message"`
		}
		if json.Unmarshal(e.Error, &o) == nil && o.Message != "" {
			return o.Message
		}
		var s string
		if json.Unmarshal(e.Error, &s) == nil && s != "" {
			return s
		}
	}
	return fmt.Sprintf("LM Studio a répondu %d", status)
}

func (a *app) models() ([]lmModel, error) {
	var r struct {
		Models []lmModel `json:"models"`
	}
	err := a.lm("GET", "/api/v1/models", nil, 4*time.Second, &r)
	llm := []lmModel{}
	for _, m := range r.Models {
		if m.Type == "" || m.Type == "llm" {
			llm = append(llm, m)
		}
	}
	return llm, err
}

func (a *app) setJob(f func(*job)) {
	a.jobMu.Lock()
	f(&a.job)
	a.jobMu.Unlock()
}

func (a *app) getJob() job {
	a.jobMu.Lock()
	defer a.jobMu.Unlock()
	return a.job
}

// begin réserve la tâche de fond ; false si une autre tourne déjà.
func (a *app) begin(stage, text string) bool {
	a.jobMu.Lock()
	defer a.jobMu.Unlock()
	if a.job.Running {
		return false
	}
	a.job = job{Running: true, Stage: stage, Text: text}
	return true
}

func (a *app) finish(err error) {
	a.setJob(func(j *job) {
		j.Running = false
		if err != nil {
			log.Println("tâche:", err)
			j.Stage, j.Error, j.Text = "erreur", err.Error(), ""
		} else {
			j.Stage, j.Text, j.Error = "pret", "Prêt", ""
		}
	})
}

// ensureServer démarre LM Studio et son serveur s'ils ne répondent pas.
func (a *app) ensureServer() error {
	if _, err := a.models(); err == nil {
		return nil
	}
	a.mu.Lock()
	port := a.cfg.LMPort
	a.mu.Unlock()
	a.setJob(func(j *job) { j.Stage, j.Text = "serveur", "Démarrage de LM Studio" })

	lms := findLMS()
	var cliErr error
	if lms != "" {
		out, err := runHidden(100*time.Second, lms, "server", "start", "--port", fmt.Sprint(port))
		if err != nil {
			cliErr = fmt.Errorf("%s", firstLine(out, err))
			log.Println("lms server start:", err, out)
		}
	}
	if a.waitServer(20 * time.Second) {
		return nil
	}
	// Secours : on ouvre l'application, puis on redemande le serveur.
	if exe := findLMStudioApp(); exe != "" {
		if err := startDetached(exe); err == nil {
			a.setJob(func(j *job) { j.Text = "Ouverture de l'application LM Studio" })
			for i := 0; i < 6; i++ {
				time.Sleep(6 * time.Second)
				if lms != "" {
					_, _ = runHidden(30*time.Second, lms, "server", "start", "--port", fmt.Sprint(port))
				}
				if a.waitServer(4 * time.Second) {
					return nil
				}
			}
		}
	}
	if lms == "" && findLMStudioApp() == "" {
		return errors.New("LM Studio est introuvable sur ce PC. Installe-le et ouvre-le une première fois.")
	}
	if cliErr != nil {
		return fmt.Errorf("LM Studio n'a pas démarré : %v", cliErr)
	}
	return errors.New("LM Studio n'a pas répondu. Ouvre-le une fois sur le PC pour voir s'il demande quelque chose.")
}

func (a *app) waitServer(d time.Duration) bool {
	end := time.Now().Add(d)
	for {
		if _, err := a.models(); err == nil {
			return true
		}
		if time.Now().After(end) {
			return false
		}
		time.Sleep(700 * time.Millisecond)
	}
}

type startReq struct {
	Model   string `json:"model"`
	Context int    `json:"context"`
	Retest  bool   `json:"retest"`
}

func (a *app) runStart(in startReq) error {
	if err := a.ensureServer(); err != nil {
		return err
	}
	ms, err := a.models()
	if err != nil {
		return err
	}
	if len(ms) == 0 {
		return errors.New("Aucun modèle installé dans LM Studio. Télécharge le modèle conseillé depuis l'app.")
	}
	var want *lmModel
	for i := range ms {
		if in.Model != "" && ms[i].Key == in.Model {
			want = &ms[i]
		}
	}
	if in.Model != "" && want == nil {
		return fmt.Errorf("Le modèle « %s » n'est plus dans LM Studio. Choisis-en un autre.", in.Model)
	}
	if want == nil { // pas de préférence : le serveur suffit
		return nil
	}
	if in.Retest {
		a.setFit(want.Key, nil)
	}
	if len(want.Loaded) > 0 && !in.Retest && !a.needsTuning(want) {
		have, fit := want.Loaded[0].Config.Context, a.fit(want.Key)
		if in.Context == 0 || have >= in.Context || (fit != nil && fit.Asked == in.Context && have >= fit.Context) {
			return nil
		}
	}
	return a.loadTuned(want, in.Context)
}

type downloadReq struct {
	Model string `json:"model"`
	Quant string `json:"quant"`
}

func (a *app) runDownload(in downloadReq) error {
	if err := a.ensureServer(); err != nil {
		return err
	}
	a.setJob(func(j *job) { j.Stage, j.Text = "telechargement", "Préparation du téléchargement" })
	type st struct {
		JobID  string  `json:"job_id"`
		Status string  `json:"status"`
		Total  int64   `json:"total_size_bytes"`
		Done   int64   `json:"downloaded_bytes"`
		Speed  float64 `json:"bytes_per_second"`
	}
	body := map[string]string{"model": in.Model}
	if in.Quant != "" {
		body["quantization"] = in.Quant
	}
	var s st
	if err := a.lm("POST", "/api/v1/models/download", body, 60*time.Second, &s); err != nil {
		return err
	}
	id, misses := s.JobID, 0
	for {
		switch s.Status {
		case "completed", "already_downloaded":
			return nil
		case "failed":
			return errors.New("Le téléchargement a échoué. Vérifie la place sur ton disque, puis relance.")
		}
		a.setJob(func(j *job) {
			j.Text, j.Done, j.Total, j.Speed = "Téléchargement du modèle", s.Done, s.Total, int64(s.Speed)
			if s.Status == "paused" {
				j.Text = "Téléchargement en pause dans LM Studio"
			}
		})
		if id == "" {
			return errors.New("LM Studio n'a pas lancé le téléchargement.")
		}
		time.Sleep(1500 * time.Millisecond)
		var n st
		if err := a.lm("GET", "/api/v1/models/download/status/"+url.PathEscape(id), nil, 10*time.Second, &n); err != nil {
			if misses++; misses > 20 {
				return err
			}
			continue
		}
		misses, s = 0, n
	}
}

func (a *app) statusMap() map[string]any {
	out := map[string]any{"version": Version, "job": a.getJob(), "server": false, "models": []any{}}
	ms, err := a.models()
	if err != nil {
		return out
	}
	out["server"] = true
	list := []map[string]any{}
	for _, m := range ms {
		q := ""
		if m.Quant != nil {
			q = m.Quant.Name
		}
		e := map[string]any{"key": m.Key, "name": m.Name, "size": m.Size, "params": m.Params, "quant": q, "max": m.MaxContext}
		if len(m.Loaded) > 0 {
			e["loaded"], e["context"] = m.Loaded[0].ID, m.Loaded[0].Config.Context
			e["tune"] = a.needsTuning(&m)
			if f := a.fit(m.Key); f != nil {
				e["speed"], e["partial"] = f.Speed, f.GPU != "max"
			}
		}
		list = append(list, e)
	}
	out["models"] = list
	return out
}

func (a *app) unloadAll() error {
	ms, err := a.models()
	if err != nil {
		return nil
	}
	for _, m := range ms {
		for _, i := range m.Loaded {
			if err := a.lm("POST", "/api/v1/models/unload", map[string]string{"instance_id": i.ID}, 60*time.Second, nil); err != nil {
				return err
			}
		}
	}
	return nil
}

// ---------------------------------------------------------------- serveurs

func readJSON(w http.ResponseWriter, r *http.Request, v any) bool {
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<16)).Decode(v); err != nil && err != io.EOF {
		fail(w, 400, "Demande illisible.")
		return false
	}
	return true
}

func reply(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(v)
}

func fail(w http.ResponseWriter, code int, msg string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": msg})
}

func (a *app) startHandler(w http.ResponseWriter, r *http.Request) {
	var in startReq
	if !readJSON(w, r, &in) {
		return
	}
	if a.begin("serveur", "Vérification de LM Studio") {
		go func() { a.finish(a.runStart(in)) }()
	}
	reply(w, a.getJob())
}

func (a *app) phoneMux() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("GET /hello", func(w http.ResponseWriter, r *http.Request) {
		reply(w, map[string]any{"app": "storytime", "version": Version})
	})
	m.HandleFunc("POST /pair", a.pair)
	m.HandleFunc("GET /status", a.auth(func(w http.ResponseWriter, r *http.Request) {
		s := a.statusMap()
		s["mac"] = macs()
		reply(w, s)
	}))
	m.HandleFunc("POST /start", a.auth(a.startHandler))
	m.HandleFunc("POST /download", a.auth(func(w http.ResponseWriter, r *http.Request) {
		var in downloadReq
		if !readJSON(w, r, &in) {
			return
		}
		if !strings.HasPrefix(in.Model, "https://huggingface.co/") {
			fail(w, 400, "Seuls les liens Hugging Face sont acceptés.")
			return
		}
		if a.begin("telechargement", "Vérification de LM Studio") {
			go func() { a.finish(a.runDownload(in)) }()
		}
		reply(w, a.getJob())
	}))
	m.HandleFunc("POST /update", a.auth(func(w http.ResponseWriter, r *http.Request) {
		select {
		case a.checkNow <- struct{}{}:
		default:
		}
		reply(w, map[string]bool{"ok": true})
	}))
	m.HandleFunc("POST /stop", a.auth(func(w http.ResponseWriter, r *http.Request) {
		if err := a.unloadAll(); err != nil {
			fail(w, 502, err.Error())
			return
		}
		reply(w, map[string]bool{"ok": true})
	}))
	m.HandleFunc("PUT /backup", a.auth(a.putBackup))
	m.HandleFunc("GET /backup", a.auth(a.getBackup))
	m.HandleFunc("/lm/", a.auth(a.proxy()))
	return m
}

// proxy relaie uniquement l'API de discussion vers LM Studio, sans mettre le flux en tampon.
func (a *app) proxy() http.HandlerFunc {
	rp := &httputil.ReverseProxy{
		FlushInterval: -1,
		Rewrite: func(pr *httputil.ProxyRequest) {
			u, _ := url.Parse(a.lmBase())
			pr.Out.URL.Scheme, pr.Out.URL.Host = u.Scheme, u.Host
			pr.Out.URL.Path = strings.TrimPrefix(pr.In.URL.Path, "/lm")
			pr.Out.Host = u.Host
			pr.Out.Header.Del("Authorization")
			pr.Out.Header.Del("Origin")
			if t := a.lmToken(); t != "" {
				pr.Out.Header.Set("Authorization", "Bearer "+t)
			}
		},
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			if r.Context().Err() == nil {
				fail(w, 502, "LM Studio ne répond pas.")
			}
		},
	}
	return func(w http.ResponseWriter, r *http.Request) {
		switch strings.TrimPrefix(r.URL.Path, "/lm") {
		case "/v1/chat/completions", "/v1/models":
			a.talking.Add(1)
			defer func() { a.talking.Add(-1); a.lastUse.Store(time.Now().Unix()) }()
			rp.ServeHTTP(w, r)
		default:
			fail(w, 404, "Adresse inconnue.")
		}
	}
}

// stayAwake empêche la mise en veille automatique tant que le téléphone parle au PC,
// puis quinze minutes de plus. Personne ne touche la souris quand on joue depuis le canapé.
func (a *app) stayAwake() {
	for {
		if a.talking.Load() > 0 || a.getJob().Running || time.Now().Unix()-a.lastUse.Load() < 15*60 {
			keepSystemAwake()
		}
		time.Sleep(30 * time.Second)
	}
}

func (a *app) backupDir() string { return filepath.Join(a.dir, "sauvegardes") }

func (a *app) backups() []string {
	l, _ := filepath.Glob(filepath.Join(a.backupDir(), "story-time-*.json"))
	sort.Strings(l)
	return l
}

func (a *app) putBackup(w http.ResponseWriter, r *http.Request) {
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 300<<20))
	if err != nil || !json.Valid(b) {
		fail(w, 400, "Sauvegarde illisible.")
		return
	}
	_ = os.MkdirAll(a.backupDir(), 0o755)
	p := filepath.Join(a.backupDir(), "story-time-"+time.Now().Format("2006-01-02_15-04-05")+".json")
	if err := os.WriteFile(p, b, 0o600); err != nil {
		fail(w, 500, err.Error())
		return
	}
	for l := a.backups(); len(l) > maxBackups; l = l[1:] {
		_ = os.Remove(l[0])
	}
	reply(w, map[string]bool{"ok": true})
}

func (a *app) getBackup(w http.ResponseWriter, r *http.Request) {
	l := a.backups()
	if len(l) == 0 {
		fail(w, 404, "Aucune sauvegarde sur ce PC.")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	http.ServeFile(w, r, l[len(l)-1])
}

func (a *app) localMux(quit chan<- struct{}) http.Handler {
	m := http.NewServeMux()
	// Garde : page servie seulement à ce PC, et actions refusées aux autres sites web.
	guard := func(h http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			if r.Host != localAddr && r.Host != "localhost:3336" {
				fail(w, 403, "Refusé.")
				return
			}
			if r.Method != "GET" && r.Header.Get("X-StoryTime") != "1" {
				fail(w, 403, "Refusé.")
				return
			}
			h(w, r)
		}
	}
	m.HandleFunc("GET /{$}", guard(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write(pageHTML)
	}))
	m.HandleFunc("GET /logo.png", guard(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "image/png")
		_, _ = w.Write(logoPNG)
	}))
	m.HandleFunc("GET /etat", guard(func(w http.ResponseWriter, r *http.Request) {
		s := a.statusMap()
		s["code"], s["ip"], s["dir"] = a.currentCode(), lanIPs(), a.backupDir()
		a.mu.Lock()
		names := []map[string]string{}
		for _, d := range a.cfg.Devices {
			names = append(names, map[string]string{"name": d.Name, "added": d.Added, "id": d.Hash[:12]})
		}
		a.mu.Unlock()
		s["devices"] = names
		reply(w, s)
	}))
	m.HandleFunc("POST /demarrer", guard(a.startHandler))
	m.HandleFunc("POST /oublier", guard(func(w http.ResponseWriter, r *http.Request) {
		var in struct{ ID string }
		if !readJSON(w, r, &in) {
			return
		}
		a.mu.Lock()
		keep := []device{}
		for _, d := range a.cfg.Devices {
			if d.Hash[:12] != in.ID {
				keep = append(keep, d)
			}
		}
		a.cfg.Devices = keep
		a.save()
		a.mu.Unlock()
		reply(w, map[string]bool{"ok": true})
	}))
	stop := func(w http.ResponseWriter) {
		reply(w, map[string]bool{"ok": true})
		go func() { time.Sleep(300 * time.Millisecond); quit <- struct{}{} }()
	}
	m.HandleFunc("POST /quitter", guard(func(w http.ResponseWriter, r *http.Request) { stop(w) }))
	m.HandleFunc("POST /desinstaller", guard(func(w http.ResponseWriter, r *http.Request) {
		uninstall()
		stop(w)
	}))
	return m
}

func (a *app) certificate() (tls.Certificate, error) {
	cp, kp := filepath.Join(a.dir, "cert.pem"), filepath.Join(a.dir, "key.pem")
	if c, err := tls.LoadX509KeyPair(cp, kp); err == nil {
		return c, nil
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return tls.Certificate{}, err
	}
	serial, _ := rand.Int(rand.Reader, big.NewInt(1<<62))
	t := x509.Certificate{
		SerialNumber: serial, Subject: pkix.Name{CommonName: "Story Time PC"},
		NotBefore: time.Now().Add(-24 * time.Hour), NotAfter: time.Now().AddDate(30, 0, 0),
		KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		DNSNames: []string{"story-time.local"},
	}
	der, err := x509.CreateCertificate(rand.Reader, &t, &t, &key.PublicKey, key)
	if err != nil {
		return tls.Certificate{}, err
	}
	kb, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		return tls.Certificate{}, err
	}
	if err := os.WriteFile(kp, pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: kb}), 0o600); err != nil {
		return tls.Certificate{}, err
	}
	if err := os.WriteFile(cp, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), 0o600); err != nil {
		return tls.Certificate{}, err
	}
	return tls.LoadX509KeyPair(cp, kp)
}

func firstLine(out string, err error) string {
	for _, l := range strings.Split(out, "\n") {
		if l = strings.TrimSpace(l); l != "" {
			return l
		}
	}
	return err.Error()
}

func localPost(path string) error {
	req, _ := http.NewRequest("POST", "http://"+localAddr+path, strings.NewReader("{}"))
	req.Header.Set("X-StoryTime", "1")
	res, err := (&http.Client{Timeout: 3 * time.Second}).Do(req)
	if err != nil {
		return err
	}
	res.Body.Close()
	return nil
}

func main() {
	quiet := false
	for _, x := range os.Args[1:] {
		quiet = quiet || x == "--silencieux"
	}
	a := &app{dir: dataDir(), checkNow: make(chan struct{}, 1)}
	if err := os.MkdirAll(a.dir, 0o755); err != nil {
		log.Fatal(err)
	}
	logPath := filepath.Join(a.dir, "journal.txt")
	if st, err := os.Stat(logPath); err == nil && st.Size() > 1<<20 {
		_ = os.Rename(logPath, logPath+".ancien")
	}
	if f, err := os.OpenFile(logPath, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		log.SetOutput(f)
	}

	// Première ouverture : on s'installe, puis la copie installée prend le relais.
	if handled := installIfNeeded(quiet); handled {
		return
	}
	a.load()

	ll, err := net.Listen("tcp", localAddr)
	if err != nil { // déjà lancé : on montre simplement la page
		if !quiet {
			openBrowser("http://" + localAddr)
		}
		return
	}
	cert, err := a.certificate()
	if err != nil {
		log.Fatal(err)
	}
	pl, err := tls.Listen("tcp", phoneAddr, &tls.Config{Certificates: []tls.Certificate{cert}, MinVersion: tls.VersionTLS12})
	if err != nil {
		log.Println("port 3335:", err)
		showError("Le port 3335 est déjà utilisé par un autre programme. Ferme-le, puis relance Story Time.")
		return
	}
	quit := make(chan struct{}, 1)
	nolog := log.New(io.Discard, "", 0)
	go func() {
		log.Println((&http.Server{Handler: a.phoneMux(), ReadHeaderTimeout: 10 * time.Second, ErrorLog: nolog}).Serve(pl))
	}()
	go func() {
		log.Println((&http.Server{Handler: a.localMux(quit), ReadHeaderTimeout: 10 * time.Second}).Serve(ll))
	}()
	log.Println("Story Time PC version", Version, "démarré")
	if !quiet {
		openBrowser("http://" + localAddr)
	}
	restart := make(chan struct{}, 1)
	go a.updateLoop(restart)
	go a.stayAwake()
	select {
	case <-quit:
	case <-restart:
		ll.Close()
		pl.Close()
		relaunch()
	}
}
