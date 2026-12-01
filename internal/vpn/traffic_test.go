package vpn

import (
	"testing"
)

func TestCounterDelta(t *testing.T) {
	if got := counterDelta(100, 350); got != 250 {
		t.Fatalf("expected 250, got %d", got)
	}
	// 32-bit wraparound: 0xFFFFFFFF -> 99 should yield 100.
	if got := counterDelta(uint64(^uint32(0)), 99); got != 100 {
		t.Fatalf("expected 100 on 32-bit wrap, got %d", got)
	}
}
