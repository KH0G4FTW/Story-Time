package main

import (
	"context"
	"encoding/json"
	"io"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

const (
	createNoWindow  = 0x08000000
	detachedProcess = 0x00000008
	runKey          = `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`
)

func hidden(c *exec.Cmd) *exec.Cmd {
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
	return c
}

func runHidden(timeout time.Duration, name string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	c := hidden(exec.CommandContext(ctx, name, args...))
	c.WaitDelay = 2 * time.Second // l'appli lancée par lms peut garder la sortie ouverte
	out, err := c.CombinedOutput()
	return string(out), err
}

func startDetached(name string, args ...string) error {
	c := exec.Command(name, args...)
	c.SysProcAttr = &syscall.SysProcAttr{CreationFlags: detachedProcess}
	if err := c.Start(); err != nil {
		return err
	}
	return c.Process.Release()
}

func exists(p string) bool { st, err := os.Stat(p); return err == nil && !st.IsDir() }

func lmHome() string {
	home, _ := os.UserHomeDir()
	if b, err := os.ReadFile(filepath.Join(home, ".lmstudio-home-pointer")); err == nil {
		if p := strings.TrimSpace(string(b)); p != "" {
			return p
		}
	}
	return filepath.Join(home, ".lmstudio")
}

func findLMS() string {
	if p := filepath.Join(lmHome(), "bin", "lms.exe"); exists(p) {
		return p
	}
	if p, err := exec.LookPath("lms.exe"); err == nil {
		return p
	}
	return ""
}

func findLMStudioApp() string {
	if b, err := os.ReadFile(filepath.Join(lmHome(), ".internal", "app-install-location.json")); err == nil {
		var o struct{ Path string }
		if json.Unmarshal(b, &o) == nil && exists(o.Path) {
			return o.Path
		}
	}
	for _, p := range []string{
		filepath.Join(os.Getenv("LOCALAPPDATA"), "Programs", "LM Studio", "LM Studio.exe"),
		filepath.Join(os.Getenv("ProgramFiles"), "LM Studio", "LM Studio.exe"),
	} {
		if exists(p) {
			return p
		}
	}
	return ""
}

func openBrowser(u string) {
	_ = hidden(exec.Command("rundll32", "url.dll,FileProtocolHandler", u)).Start()
}

// kept garde les chaînes passées à Windows en vie jusqu'à la fin du programme.
var kept []*uint16

func utf16(s string) uintptr {
	p, _ := syscall.UTF16PtrFromString(s)
	kept = append(kept, p)
	return uintptr(unsafe.Pointer(p))
}

func messageBox(text string, flags uintptr) int {
	r, _, _ := syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, utf16(text), utf16("Story Time"), flags)
	return int(r)
}

func keepSystemAwake() {
	const systemRequired = 0x1 // remet à zéro le compte à rebours de mise en veille
	_, _, _ = syscall.NewLazyDLL("kernel32.dll").NewProc("SetThreadExecutionState").Call(systemRequired)
}

func showError(text string) { messageBox(text, 0x10) }

func installedPath() string { return filepath.Join(dataDir(), "StoryTime-PC.exe") }

// installIfNeeded copie le programme dans le dossier de l'utilisateur, le lance avec Windows,
// et autorise le port 3335 dans le pare-feu (une seule demande d'autorisation).
func installIfNeeded(quiet bool) bool {
	me, err := os.Executable()
	if err != nil {
		return false
	}
	dst := installedPath()
	_ = os.Remove(dst + ".old")
	if strings.EqualFold(filepath.Clean(me), filepath.Clean(dst)) {
		return false
	}
	if messageBox("Installer le compagnon Story Time sur ce PC ?\n\nIl démarrera avec Windows, en arrière-plan, pour que ton téléphone puisse lancer LM Studio.\n\nWindows va demander une autorisation pour ouvrir le port 3335 dans le pare-feu.", 0x4|0x20) != 6 {
		return true
	}
	_ = localPost("/quitter") // une ancienne version tourne peut-être déjà
	time.Sleep(900 * time.Millisecond)
	if err := copyFile(me, dst); err != nil {
		showError("Installation impossible : " + err.Error())
		return true
	}
	if out, err := runHidden(15*time.Second, "reg", "add", runKey, "/v", "StoryTime", "/t", "REG_SZ", "/d", `"`+dst+`" --silencieux`, "/f"); err != nil {
		log.Println("démarrage auto:", err, out)
	}
	args := `advfirewall firewall add rule name="Story Time" dir=in action=allow protocol=TCP localport=3335 program="` + dst + `" profile=any`
	r, _, _ := syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW").Call(0, utf16("runas"), utf16("netsh.exe"), utf16(args), 0, 0)
	if r <= 32 {
		messageBox("Le pare-feu n'a pas été ouvert. Si Windows te demande d'autoriser Story Time, accepte.", 0x30)
	}
	shortcut(dst)
	if err := startDetached(dst); err != nil {
		showError("Le programme installé n'a pas démarré : " + err.Error())
	}
	return true
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}

func linkPath() string {
	return filepath.Join(os.Getenv("APPDATA"), "Microsoft", "Windows", "Start Menu", "Programs", "Story Time PC.lnk")
}

func psQuote(s string) string { return "'" + strings.ReplaceAll(s, "'", "''") + "'" }

func shortcut(target string) {
	s := "$s=(New-Object -ComObject WScript.Shell).CreateShortcut(" + psQuote(linkPath()) + ");$s.TargetPath=" + psQuote(target) + ";$s.Save()"
	if out, err := runHidden(20*time.Second, "powershell", "-NoProfile", "-Command", s); err != nil {
		log.Println("raccourci:", err, out)
	}
}

func uninstall() {
	_, _ = runHidden(15*time.Second, "reg", "delete", runKey, "/v", "StoryTime", "/f")
	_ = os.Remove(linkPath())
}

func relaunch() { _ = startDetached(installedPath(), "--silencieux") }
