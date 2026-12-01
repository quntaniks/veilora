package app

import "github.com/irbis-sh/zen-desktop/internal/selfupdate"

type updateEventKind string

const (
	updateChannel                       = "app:update"
	updateStatusChannel                 = "app:update:status"
	updateAvailable     updateEventKind = "updateAvailable"
)

type updateEvent struct {
	Kind updateEventKind `json:"kind"`
}

func (e *frontendEvents) OnUpdateAvailable() {
	e.emit(updateChannel, updateEvent{Kind: updateAvailable})
}

func (e *frontendEvents) OnUpdateStatusChanged(status selfupdate.UpdateStatus) {
	e.emit(updateStatusChannel, status)
}
