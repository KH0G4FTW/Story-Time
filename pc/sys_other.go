//go:build !windows

package main

// Version de développement (Linux, macOS) : sert aux tests, sans installation.

import (
	"context"
	"log"
	"os"
	"os/exec"
	"time"
)

func runHidden(timeout time.Duration, name string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	c := exec.CommandContext(ctx, name, args...)
	c.WaitDelay = 2 * time.Second
	out, err := c.CombinedOutput()
	return string(out), err
}
func startDetached(name string, args ...string) error { return exec.Command(name, args...).Start() }
func findLMS() string                                 { return os.Getenv("STORYTIME_LMS") }
func findLMStudioApp() string                         { return "" }
func openBrowser(string)                              {}
func showError(t string)                              { log.Println(t) }
func installIfNeeded(bool) bool                       { return false }
func keepSystemAwake()                                {}
func uninstall()                                      {}
func relaunch()                                       {}
