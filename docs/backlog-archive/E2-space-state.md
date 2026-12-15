# Archive: E2 — Space state

Done stories of epic E2, moved from `docs/BACKLOG.md`.

### ✅ S2.4 — MQTT is a shared service instead of being built inside the handler (M) (ex #16)
The space-state handler opens and owns its MQTT connection and reads the env vars itself, so it can't be tested without a live broker and the next MQTT feature would copy the code. Refactor; makes S2.2 and S2.3 easier to test.

**AC:** the space-state behaviour (announce change, abuse check) is covered by tests that feed fake messages, with no broker running.
**Implementation notes:** one MQTT connection in `MqttService` (`src/Services/mqttService.ts`, service `mqtt`, `Shutdownable`); handlers subscribe to topics. Announce logic moved into `SpaceStateAnnouncer` (`src/Services/spaceStateAnnouncer.ts`), unit-tested with fake messages; contract test against Mosquitto 2.0 in the test stack (port 51883). `mqttSettingsFromEnv` already refuses a missing `MQTT_URL` and an unencrypted password to a non-local broker (groundwork for S2.3; prod `mqtts://` still open). Done 2026-12-15.
