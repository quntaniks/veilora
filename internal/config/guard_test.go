package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestOpenVPNGuardPersistence(t *testing.T) {
	original := ConfigDir
	t.Cleanup(func() { ConfigDir = original })
	ConfigDir = t.TempDir()
	var c Config
	if c.GetOpenVPNGuard() {
		t.Fatal("guard must be opt-in")
	}
	if err := c.SetOpenVPNGuard(true); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(ConfigDir, "config.json"))
	if err != nil {
		t.Fatal(err)
	}
	var loaded Config
	if err = json.Unmarshal(data, &loaded); err != nil {
		t.Fatal(err)
	}
	if !loaded.GetOpenVPNGuard() {
		t.Fatal("guard preference lost after reload")
	}
	ConfigDir = filepath.Join(ConfigDir, "missing")
	if loaded.SetOpenVPNGuard(false) == nil || !loaded.GetOpenVPNGuard() {
		t.Fatal("failed save disabled protection")
	}
}
