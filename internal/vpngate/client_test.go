package vpngate

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const sampleCSV = `*vpn_servers
#HostName,IP,Score,Ping,Speed,CountryLong,CountryShort,NumVpnSessions,Uptime,TotalUsers,TotalTraffic,LogType,Operator,Message,OpenVPN_ConfigData_Base64
vpn100000001.opengw.net,198.51.100.1,12345,15,50000000,Japan,JP,5,1000,20,500000000,2weeks,Volunteer,Welcome,Y2xpZW50CmRldnBwbg==
`

func TestRelayDescriptionWithLiteralQuotes(t *testing.T) {
	raw := strings.Replace(sampleCSV, "Welcome", `Welcome to "Tokyo"`, 1)
	servers, err := parseCSV(raw)
	if err != nil || len(servers) != 1 || servers[0].Message != `Welcome to "Tokyo"` || servers[0].CountryShort != "JP" {
		t.Fatalf("unexpected parsed relays: %+v, error: %v", servers, err)
	}
}

func TestPreferredDirectoryFallback(t *testing.T) {
	previous := DirectoryURL
	t.Cleanup(func() { DirectoryURL = previous })
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/empty" {
			fmt.Fprint(w, "name,ip\nbroken,entry")
			return
		}
		fmt.Fprint(w, sampleCSV)
	}))
	defer srv.Close()
	DirectoryURL = srv.URL + "/empty"
	c := NewClient()
	if len(c.Endpoints()) != 2 || c.Endpoints()[0] != DirectoryURL || c.Endpoints()[1] != defaultPrimaryAPIURL {
		t.Fatal("expected preferred directory followed by VPN Gate")
	}
	c.httpClient = srv.Client()
	c.SetEndpoints([]string{DirectoryURL, srv.URL})
	rows, err := c.GetServers("", false)
	if err != nil || len(rows) != 1 || rows[0].IP != "198.51.100.1" {
		t.Fatalf("invalid snapshot did not trigger fallback: %v", err)
	}
}

func TestClientFallbackToMirror(t *testing.T) {
	// Primary server fails
	primaryServer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "server down", http.StatusInternalServerError)
	}))
	defer primaryServer.Close()

	// Mirror server succeeds
	mirrorServer := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain")
		fmt.Fprint(w, sampleCSV)
	}))
	defer mirrorServer.Close()

	client := NewClient()
	client.httpClient.Transport = primaryServer.Client().Transport
	client.SetEndpoints([]string{primaryServer.URL, mirrorServer.URL})

	servers, err := client.GetServers("", false)
	if err != nil {
		t.Fatalf("expected fallback to succeed, got error: %v", err)
	}

	if len(servers) != 1 {
		t.Fatalf("expected 1 server from mirror, got %d", len(servers))
	}

	if servers[0].HostName != "vpn100000001.opengw.net" {
		t.Errorf("expected HostName 'vpn100000001.opengw.net', got %q", servers[0].HostName)
	}
	if servers[0].CountryShort != "JP" {
		t.Errorf("expected CountryShort 'JP', got %q", servers[0].CountryShort)
	}
}

func TestClientAllEndpointsFail(t *testing.T) {
	server1 := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "down 1", http.StatusBadGateway)
	}))
	defer server1.Close()

	server2 := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.Error(w, "down 2", http.StatusServiceUnavailable)
	}))
	defer server2.Close()

	client := NewClient()
	client.httpClient.Transport = server1.Client().Transport
	client.SetEndpoints([]string{server1.URL, server2.URL})

	_, err := client.GetServers("", false)
	if err == nil {
		t.Fatal("expected error when all endpoints fail")
	}
}

func TestRejectInsecureDirectory(t *testing.T) {
	client := NewClient()
	client.SetEndpoints([]string{"http://example.invalid"})
	if _, err := client.GetServers("", false); err == nil || !strings.Contains(err.Error(), "requires HTTPS") {
		t.Fatalf("insecure directory allowed: %v", err)
	}
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "http://example.invalid", http.StatusFound)
	}))
	defer srv.Close()
	client.httpClient.Transport = srv.Client().Transport
	client.SetEndpoints([]string{srv.URL})
	if _, err := client.GetServers("", false); err == nil || !strings.Contains(err.Error(), "unsafe VPN directory redirect") {
		t.Fatalf("downgrade allowed: %v", err)
	}
}

func TestDirectorySnapshotIsolationAndFailedRefresh(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { fmt.Fprint(w, sampleCSV) }))
	defer srv.Close()
	c := NewClient()
	c.httpClient = srv.Client()
	c.SetEndpoints([]string{srv.URL})
	rows, err := c.GetServers("", false)
	if err != nil || len(rows) != 1 {
		t.Fatalf("initial load: %v", err)
	}
	rows[0].HostName = "changed"
	cached, err := c.GetServers("", false)
	if err != nil || len(cached) != 1 || cached[0].HostName == "changed" {
		t.Fatal("shared cached slice")
	}
	c.InvalidateCache()
	c.SetEndpoints([]string{"http://invalid.example"})
	if _, err := c.GetServers("", true); err == nil {
		t.Fatal("stale cache hid failed refresh")
	}
}

func TestRankingPreservesInputAndPenalizesMissingLatency(t *testing.T) {
	rows := []Server{{Ping: 0, OpenVPNConfigBase64: "a"}, {Ping: 10, OpenVPNConfigBase64: "b"}}
	ranked := RankServers(rows)
	if ranked[0].Ping != 10 || rows[1].ComputedScore != 0 {
		t.Fatal("bad ranking or input mutation")
	}
}
