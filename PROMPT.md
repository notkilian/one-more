# Projekt: OneMore – Last Man Standing

Entwickle eine vollständig funktionsfähige, moderne und responsive Web-App namens **OneMore**.

## 1. Grundidee

OneMore ist eine globale Fitness-Challenge, bei der alle Teilnehmer gemeinsam am 1. Januar starten.

Die Regel ist einfach:

**Jeden Tag muss genau eine Push-up-Wiederholung mehr absolviert werden als am Vortag. Wer einen einzigen Tag nicht schafft, scheidet aus.**

Das Ziel ist nicht, möglichst viele Wiederholungen zu sammeln oder einen persönlichen Rekord aufzustellen. Das Ziel ist, ein vollständiges Jahr durchzuhalten.

Am Ende eines normalen Jahres müssen insgesamt 66.795 Push-ups absolviert worden sein.

Es handelt sich um einen Last-Man-Standing-Wettbewerb:
- Alle Teilnehmer starten gemeinsam.
- Jeder muss sein tägliches Ziel rechtzeitig erreichen.
- Wer die Deadline verpasst, scheidet aus.
- Es gibt keine Joker, keine Nachholtermine und keine zweite Chance.
- Wer das gesamte Jahr durchhält, gewinnt.
- Wenn mehrere Teilnehmer durchhalten, gibt es mehrere Gewinner.

Die App soll das Gefühl vermitteln, Teil einer gemeinsamen Herausforderung zu sein, bei der jeder Tag zählt.

---

# 2. Challenge-Regeln und Tagesziele

Die Challenge beginnt am 1. Januar um 00:00 Uhr UTC+01:00.

Das Tagesziel steigt jeden Tag um genau eine Wiederholung.

| Datum | Tagesziel |
|---|---:|
| 1. Januar | 1 |
| 2. Januar | 2 |
| 3. Januar | 3 |
| 7. Januar | 7 |
| 14. Januar | 14 |
| 31. Januar | 31 |
| 28. Februar | 59 |
| 31. März | 90 |
| 30. Juni | 181 |
| 30. September | 273 |
| 31. Dezember | 365 |

Wichtig:
- Das Ziel wird anhand des Challenge-Tages berechnet, nicht anhand der Anzahl bereits abgeschlossener Trainingseinheiten.
- Jeder Teilnehmer hat dasselbe Tagesziel.
- Ein Nutzer kann sein Ziel nicht reduzieren.
- Bereits verpasste Tage können niemals nachgeholt werden.
- Es gibt keine Möglichkeit, die Challenge zurückzusetzen oder wieder einzusteigen.
- Ein abgeschlossenes Tagesziel bleibt dauerhaft gespeichert.

### Schaltjahre

Die Challenge dauert grundsätzlich vom 1. Januar bis zum 31. Dezember.

In einem Schaltjahr gibt es 366 Challenge-Tage. Das Tagesziel steigt entsprechend bis auf 366 Push-ups am 31. Dezember.

Die Gesamtzahl beträgt dann 67.161 Push-ups.

Das Ziel wird dynamisch anhand des jeweiligen Kalenderjahres berechnet.

---

# 3. Zeitzone und Deadlines

Eine der wichtigsten technischen Anforderungen ist eine absolut einheitliche Zeitberechnung.

Verwende für die gesamte Challenge eine feste Zeitzone:

**UTC+01:00 – ohne Sommerzeitumstellung.**

Verwende dafür beispielsweise `Etc/GMT-1`. Beachte, dass die POSIX-Vorzeichenkonvention bei dieser Zeitzone umgekehrt ist.

Das bedeutet:

- Ein Challenge-Tag beginnt um 00:00:00 UTC+01:00.
- Die Deadline liegt bei 00:00:00 UTC+01:00 am darauffolgenden Tag.
- Bis unmittelbar vor der Deadline muss das vollständige Tagesziel erreicht sein.
- Um Mitternacht beginnt automatisch der nächste Challenge-Tag.
- Das neue Tagesziel steigt um eine Wiederholung.

Verwende niemals die lokale Gerätezeit des Nutzers als verbindliche Zeitquelle.

Die Deadline und der Ausscheidungsstatus müssen serverseitig anhand einer vertrauenswürdigen Zeitquelle berechnet werden.

---

# 4. Live-Countdown

Der Countdown ist eines der zentralen Elemente der Anwendung.

Zeige auf dem Dashboard permanent einen gut sichtbaren Countdown bis zur nächsten Deadline.

Beispiel:

**TIME REMAINING**

<Große digitale Zeitanzeige>

04 : 32 : 18

Noch 4 Stunden, 32 Minuten und 18 Sekunden.

Der Countdown zeigt:
- Stunden
- Minuten
- Sekunden

Weitere Anforderungen:
- Aktualisierung mindestens einmal pro Sekunde.
- Synchronisierung mit der Serverzeit.
- Kein Vertrauen auf die lokale Systemuhr.
- Bei Verbindungsverlust soll der Countdown anhand der letzten bekannten Serverzeit weiterlaufen.
- Nach Ablauf der Deadline wird automatisch der nächste Challenge-Tag aktiviert beziehungsweise der Nutzer ausgeschieden, sofern das Ziel nicht erreicht wurde.

Wenn der Nutzer sein Tagesziel bereits geschafft hat, verändert sich der Countdown-Bereich:

**DAY COMPLETED**

Du hast dein heutiges Ziel erreicht.

Noch 04:32:18 bis zum nächsten Tag.

Zeige zusätzlich, wie viele Wiederholungen am nächsten Tag erforderlich sein werden.

---

# 5. Kamera-Tracking und Push-up-Erkennung

Die Push-ups müssen mithilfe der Gerätekamera automatisch erkannt und gezählt werden.

Es darf nicht möglich sein, die Wiederholungen einfach manuell einzutragen.

### Technische Umsetzung

Verwende:
- `getUserMedia` für den Kamerazugriff.
- MediaPipe Pose Landmarker für die Pose Estimation.
- Echtzeitverarbeitung im Browser.
- Lokale Verarbeitung der Kameradaten.

Die Kameraaufnahmen dürfen nicht gespeichert oder an einen Server übertragen werden.

Unterstütze:
- Smartphonekameras.
- Desktop-Webcams.
- Front- und Rückkamera, sofern verfügbar.

### Push-up-Erkennungslogik

Verwende relevante Körperlandmarken:
- Schultern
- Ellenbogen
- Handgelenke
- Hüfte

Eine gültige Wiederholung besteht aus zwei Phasen:

**DOWN**
- Nutzer senkt den Oberkörper.
- Der Ellenbogenwinkel unterschreitet einen definierten Schwellenwert.
- Die Körperposition muss ausreichend stabil erkannt werden.

**UP**
- Nutzer drückt sich wieder hoch.
- Der Ellenbogenwinkel erreicht wieder den oberen Bewegungsbereich.

Erst nach einer vollständig erkannten DOWN-UP-Bewegung wird eine Wiederholung gezählt.

Verhindere:
- Doppelte Zählungen.
- Halb ausgeführte Wiederholungen.
- Unplausible Bewegungen.
- Zählungen bei fehlender oder unzureichend erkennbarer Pose.

### Kalibrierung

Vor dem ersten Training muss eine kurze Kalibrierung erfolgen.

Die App erklärt:
1. Kamera richtig positionieren.
2. Seitlich oder schräg seitlich vor der Kamera positionieren.
3. Vollständigen Körper beziehungsweise mindestens den relevanten Oberkörperbereich sichtbar machen.
4. Eine Testbewegung durchführen.
5. Erkennung überprüfen.

Gib visuelles Feedback:
- „Position nicht erkannt“
- „Bewege dich etwas weiter nach hinten“
- „Weiter runter“
- „Drück dich hoch“
- „Wiederholung erkannt“

### Trainingsoberfläche

Während des Trainings:
- Live-Kamerabild.
- Pose-Skelett als Overlay.
- Großer Wiederholungszähler.
- Tagesziel.
- Fortschrittsbalken.
- Verbleibende Wiederholungen.
- Pause-Funktion.
- Abbrechen-Funktion.
- Optionaler Ton bei jeder erkannten Wiederholung.

Wenn das Tagesziel erreicht wurde, erscheint eine deutliche Erfolgsanimation.

---

# 6. Accounts und Registrierung

Jeder Nutzer erhält einen eigenen Account.

Die Registrierung soll unkompliziert sein.

### Registrierung

Der Nutzer kann:
- Einen Anzeigenamen wählen.
- Einen individuellen @-Tag festlegen.
- Einen Avatar auswählen oder erstellen.

Beispiele:
- @kilian
- @maxpower
- @repmaster

Anforderungen:
- Jeder @-Tag muss global eindeutig sein.
- Keine doppelten Benutzernamen.
- @-Tags müssen nachträglich änderbar sein, sofern verfügbar.
- Jeder Account bekommt eine eindeutige interne Account-ID.

### Login

- Nutzer bleiben auf ihrem Gerät angemeldet.
- Sichere Sessions werden persistent im Browser gespeichert.
- Beim erneuten Öffnen wird der Nutzer automatisch angemeldet.
- Logout ist jederzeit möglich.
- Bei einem Gerätewechsel muss eine Wiederherstellung möglich sein.

Verwende ein sicheres Authentifizierungssystem.

Speichere keine Passwörter oder sensiblen Authentifizierungsdaten unverschlüsselt in LocalStorage.

Verwende sichere Cookies oder eine vergleichbare Session-Verwaltung.

---

# 7. Account-Wiederherstellung durch persönlichen OTP

Bei der Registrierung wird für jeden Account ein individueller Recovery-Code generiert.

Dieser Code ist der persönliche Wiederherstellungsschlüssel des Accounts.

### Anforderungen

- Jeder Account bekommt einen eigenen zufälligen Code.
- Der Code ist eindeutig einem Account zugeordnet.
- Der Code wird ausschließlich bei der erstmaligen Erstellung angezeigt.
- Der Nutzer kann ihn kopieren.
- Zeige eine deutliche Warnung, dass dieser Code sicher aufbewahrt werden muss.
- Der Code bleibt dauerhaft gültig.
- Er kann mehrfach verwendet werden.
- Er funktioniert auf beliebig vielen Geräten.
- Er wird bei jeder erfolgreichen Wiederherstellung nicht ungültig.
- Der Code darf nicht mit einem anderen Account funktionieren.

### Wiederherstellungsprozess

Auf der Login-Seite gibt es eine Option:

**RESTORE ACCOUNT**

1. Nutzer gibt seinen Recovery-Code ein.
2. Das Backend überprüft den Code.
3. Der zugehörige Account wird identifiziert.
4. Eine neue sichere Browsersitzung wird erstellt.
5. Der Nutzer wird in seinem ursprünglichen Account angemeldet.

Wichtig:

Dieser Code ist ausdrücklich kein klassischer Einmal-OTP, sondern ein dauerhaft gültiger Account-Recovery-Key.

Speichere serverseitig ausschließlich einen sicheren Hash des Recovery-Codes.

Der Code darf niemals aus der Account-ID ableitbar sein.

Behandle den Recovery-Code wie ein Passwort. Ergänze Schutzmaßnahmen gegen Brute-Force-Angriffe und protokolliere verdächtige Wiederherstellungsversuche.

Ein verlorener Recovery-Code kann nicht einfach neu angezeigt werden.

---

# 8. Freunde und soziale Funktionen

Die Challenge soll gemeinsam mit Freunden absolviert werden können.

### Freunde hinzufügen

- Suche Nutzer über ihren @-Tag.
- Sende Freundschaftsanfragen.
- Nimm Anfragen an oder lehne sie ab.
- Entferne Freunde.
- Zeige eine Freundesliste.

### Freundesprofile

Jedes Profil zeigt:
- Avatar.
- Anzeigenamen.
- @-Tag.
- Aktuellen Status.
- Heutiges Tagesziel.
- Heutigen Fortschritt.
- Aktuelle Streak.
- Letzten erfolgreichen Challenge-Tag.
- Gesamtzahl absolvierter Push-ups.

### Freunde vergleichen

Zeige eine Übersicht mit:
- Aktiven Freunden.
- Bereits ausgeschiedenen Freunden.
- Freunden, die ihr heutiges Ziel bereits erreicht haben.
- Freunden, die noch trainieren müssen.

Die soziale Komponente soll motivieren, aber keinen unfairen Wettbewerb erzeugen.

---

# 9. Last-Man-Standing-System

Dies ist das zentrale Wettbewerbssystem.

Es muss zuverlässig und vollständig serverseitig funktionieren.

### Teilnehmerstatus

Jeder Teilnehmer hat einen der folgenden Status:

- `ACTIVE`: Teilnehmer ist noch in der Challenge.
- `DAY_COMPLETED`: Tagesziel wurde erreicht.
- `ELIMINATED`: Teilnehmer hat die Deadline verpasst.
- `WINNER`: Teilnehmer hat die gesamte Challenge erfolgreich abgeschlossen.

### Ausscheiden

Wenn ein Teilnehmer sein Tagesziel bis zur Deadline nicht erreicht:

1. Das Backend erkennt das verpasste Tagesziel.
2. Der Status wird auf `ELIMINATED` gesetzt.
3. Der letzte erfolgreiche Challenge-Tag wird gespeichert.
4. Die Gesamtzahl der absolvierten Push-ups wird gespeichert.
5. Der Nutzer kann nicht mehr an der laufenden Challenge teilnehmen.

Ein ausgeschiedener Nutzer:
- Kann sein Profil weiterhin sehen.
- Kann Statistiken einsehen.
- Kann andere Teilnehmer beobachten.
- Kann keine weiteren Wiederholungen für die Challenge einreichen.
- Kann nicht wieder in die laufende Challenge eintreten.

Es darf keine Möglichkeit geben, den Status durch Manipulation des Frontends zurückzusetzen.

### Gewinner

Am 31. Dezember beziehungsweise nach dem letzten Challenge-Tag werden alle noch aktiven Teilnehmer als Gewinner markiert.

Wenn mehrere Teilnehmer durchhalten, gibt es mehrere Gewinner.

Es gibt keine künstliche Entscheidung zwischen mehreren Gewinnern.

---

# 10. Dashboard

Das Dashboard ist die wichtigste Seite der Anwendung.

Es soll übersichtlich, minimalistisch und gleichzeitig motivierend sein.

### Prioritäten

1. Heutiges Tagesziel.
2. Bereits absolvierte Wiederholungen.
3. Noch fehlende Wiederholungen.
4. Countdown bis zur Deadline.
5. Eigener Status.
6. Anzahl aktiver Teilnehmer.
7. Anzahl ausgeschiedener Teilnehmer.

### Beispiel für einen aktiven Nutzer

OneMore

DAY 028

28 PUSH-UPS

<Großer kreisförmiger Fortschrittsindikator>

18 / 28 COMPLETED

10 REMAINING

TIME REMAINING

04 : 32 : 18

<START TRAINING>

12 DAY STREAK

ACTIVE PLAYERS: 248

ELIMINATED: 152

### Wenn das Tagesziel erreicht wurde

DAY COMPLETED

28 / 28 PUSH-UPS

YOU SURVIVED ANOTHER DAY.

NEXT TARGET: 29

NEXT DEADLINE IN:

04 : 32 : 18

### Wenn der Nutzer ausgeschieden ist

ELIMINATED

You didn't make it.

Last completed day: 27

Total push-ups: 378

Du kannst weiterhin die Challenge verfolgen, bist aber ausgeschieden.

---

# 11. Profile und Statistiken

Jeder Nutzer erhält eine eigene Profilseite.

Zeige:
- Avatar.
- Anzeigenamen.
- @-Tag.
- Registrierungsdatum.
- Aktuellen Challenge-Tag.
- Aktuelle Streak.
- Längste Streak.
- Erfolgreich absolvierte Tage.
- Verpasste Tage.
- Gesamtzahl erkannter Push-ups.
- Erfolgsquote.
- Aktuellen Status.

### Kalender

Erstelle eine Jahreskalenderansicht.

Farbliche Kennzeichnung:
- Grün: Tagesziel erreicht.
- Rot: Tag verpasst beziehungsweise ausgeschieden.
- Grau: Noch nicht erreicht.
- Dezente Hervorhebung: Aktueller Tag.

### Statistiken

- Gesamtzahl der Push-ups.
- Durchschnittliche Wiederholungen pro Tag.
- Längste Streak.
- Erfolgreich absolvierte Challenge-Tage.
- Fortschrittsdiagramm über das Jahr.

---

# 12. Globale Challenge-Übersicht

Erstelle eine eigene Seite, auf der alle Teilnehmer der aktuellen Challenge sichtbar sind.

Zeige:
- Gesamtzahl der registrierten Teilnehmer.
- Anzahl aktiver Teilnehmer.
- Anzahl ausgeschiedener Teilnehmer.
- Anzahl bereits erfolgreicher Tage.
- Aktuell längste Streak.
- Verteilung der ausgeschiedenen Teilnehmer nach Challenge-Tag.

Die Übersicht soll den Fortschritt der gesamten Community visualisieren.

### Teilnehmerliste

Filter:
- Alle.
- Aktiv.
- Ausgeschieden.
- Freunde.

Sortierung:
- Letzter erfolgreicher Tag.
- Aktuelle Streak.
- Gesamtzahl Push-ups.

Wichtig: Ein ausgeschiedener Teilnehmer darf niemals vor einem aktiven Teilnehmer als erfolgreicher dargestellt werden.

---

# 13. Design und User Experience

Das Design soll hochwertig, minimalistisch und modern wirken.

Orientiere dich an modernen Fitness- und Performance-Apps sowie an hochwertigen Social-Competition-Produkten.

Keine generische KI-Dashboard-Optik.

### Designprinzipien

- Dark Mode als primäres Design.
- Klare, hochwertige Typografie.
- Große Zahlen und Countdown-Anzeigen.
- Wenige gezielt eingesetzte Farben.
- Dezente Animationen.
- Flüssige Übergänge.
- Klare visuelle Hierarchie.
- Keine überladenen Dashboards.
- Mobile First.

### Farbkonzept

- Dunkler Hintergrund.
- Helle Schrift.
- Grün für erfolgreich abgeschlossene Tage.
- Rot für ausgeschiedene Teilnehmer.
- Eine dezente Akzentfarbe für aktive Elemente.
- Orange oder Gelb für zeitkritische Countdowns.

### Navigation

Vier Hauptbereiche:

1. **Home:** Tagesziel, Countdown und Training.
2. **Friends:** Freunde, Aktivitäten und Vergleiche.
3. **Challenge:** Globale Teilnehmerübersicht.
4. **Profile:** Persönliche Statistiken und Einstellungen.

Die Navigation muss auf Smartphones und Desktopgeräten gleichermaßen gut funktionieren.

---

# 14. Technische Architektur

Verwende einen modernen und wartbaren Tech-Stack.

Empfehlungen:

Frontend:
- React oder Next.js.
- TypeScript.
- Tailwind CSS.

Kamera:
- MediaPipe Pose Landmarker.
- getUserMedia.

Backend:
- Supabase oder eine vergleichbare Backend-Lösung.
- PostgreSQL.
- Sichere Authentifizierung.
- Serverseitige Funktionen für Challenge-Logik.

Hosting:
- Produktionsfähiges Hosting.
- HTTPS.
- PWA-Unterstützung.

### Datenbankstruktur

Erstelle mindestens folgende Tabellen:

**Users**
- ID
- Username
- Display Name
- Avatar
- Recovery Hash
- Created At
- Challenge Status

**Friendships**
- ID
- User ID
- Friend ID
- Status
- Created At

**Training Sessions**
- ID
- User ID
- Challenge Day
- Repetitions
- Started At
- Completed At
- Verification Status

**Daily Progress**
- ID
- User ID
- Challenge Day
- Target
- Completed Repetitions
- Status
- Deadline

**Challenge**
- ID
- Year
- Start Date
- End Date
- Timezone
- Status

### Sicherheit

- Nutzer dürfen nur ihre eigenen Trainingsdaten verändern.
- Challenge-Fortschritte müssen serverseitig validiert werden.
- Recovery-Codes dürfen niemals öffentlich abrufbar sein.
- Verwende Row Level Security, sofern Supabase eingesetzt wird.
- Verhindere manipulierte Trainingsdaten durch einfache API-Requests.
- Verhindere doppelte Einreichungen.
- Verwende serverseitige Zeitstempel.
- Alle relevanten Änderungen müssen nachvollziehbar sein.

---

# 15. Trainingsdaten und Manipulationsschutz

Da die Challenge auf Fairness basiert, müssen die Trainingsdaten zuverlässig sein.

Die Kameraerkennung läuft lokal im Browser. Der Server erhält keine Kameraaufnahmen, sondern ausschließlich die Trainingsergebnisse und zugehörigen Metadaten.

Implementiere:
- Serverseitige Prüfung der Challenge-Deadlines.
- Plausibilitätsprüfung der Wiederholungsanzahl.
- Speicherung der Trainingssessions.
- Schutz vor doppelten Übertragungen.
- Serverseitige Statusänderungen.
- Nachvollziehbare Zeitstempel.

Berücksichtige, dass reine Browser-Pose-Erkennung nicht vollständig manipulationssicher ist. Baue deshalb eine robuste Plausibilitätsprüfung und eine möglichst nachvollziehbare Trainingshistorie.

Versprich keine absolute Manipulationssicherheit.

---

# 16. Sonderfälle

Berücksichtige folgende Situationen:

- Nutzer registriert sich erst nach dem 1. Januar.
- Nutzer öffnet die App mehrere Tage nicht.
- Nutzer wechselt das Gerät.
- Nutzer löscht Browserdaten.
- Nutzer verliert seinen Recovery-Code.
- Kamera wird während des Trainings getrennt.
- Internetverbindung fällt während des Trainings aus.
- Nutzer erreicht sein Ziel kurz vor Mitternacht.
- Nutzer wechselt die Zeitzone.
- Nutzer manipuliert die lokale Systemzeit.
- Nutzer versucht, Trainingsdaten rückwirkend einzureichen.
- Nutzer versucht, nach dem Ausscheiden weiterzumachen.
- Nutzer versucht, mehrere Accounts zur Manipulation der Rangliste einzusetzen.

### Offline-Funktion

Während eines Trainings darf ein kurzfristiger Verbindungsverlust nicht automatisch zum Verlust bereits erkannter Wiederholungen führen.

Speichere vorläufige Trainingsdaten lokal zwischen und synchronisiere sie später.

Wichtig: Eine Offline-Session darf nur dann anerkannt werden, wenn ihr tatsächlicher Abschlusszeitpunkt zuverlässig innerhalb der Deadline nachgewiesen werden kann. Vertraue dafür nicht einfach auf einen manipulierbaren lokalen Zeitstempel.

---

# 17. PWA und mobile Nutzung

Die App soll als Progressive Web App installierbar sein.

Anforderungen:
- Installation auf Android und iOS, soweit unterstützt.
- App-ähnliches Verhalten.
- Responsive Oberfläche.
- Schnelle Ladezeiten.
- Speicherung der Session.
- Offline-fähige Grundoberfläche.
- Push-Benachrichtigungen, sofern der Nutzer sie erlaubt.

### Benachrichtigungen

Optional sollen Nutzer Erinnerungen erhalten:

- Morgens: „Your daily reps are waiting.“
- Nachmittags: „Don't forget today's challenge.“
- Kurz vor der Deadline: „Time is running out.“

Die Benachrichtigungen dürfen nicht aufdringlich sein.

---

# 18. Entwicklungsphasen

Arbeite strukturiert und priorisiere die Funktionalität.

### Phase 1 – Fundament
- Projektstruktur.
- Designsystem.
- Backend.
- Datenbank.
- Registrierung und Login.
- @-Tags.
- Recovery-System.

### Phase 2 – Challenge-System
- Jahresbasierte Tagesziele.
- Feste UTC+01:00-Zeitzone.
- Countdown.
- Tagesfortschritt.
- Serverseitige Deadlines.
- Ausscheidungsmechanik.

### Phase 3 – Kamera
- Kamerazugriff.
- MediaPipe-Integration.
- Pose-Erkennung.
- Push-up-Zählung.
- Kalibrierung.
- Trainingsoberfläche.

### Phase 4 – Social
- Freundesystem.
- Freundschaftsanfragen.
- Profile.
- Globale Teilnehmerübersicht.
- Statistiken.

### Phase 5 – Feinschliff
- Animationen.
- PWA.
- Push-Benachrichtigungen.
- Mobile Optimierung.
- Sicherheitstests.
- Performance-Optimierung.

---

# 19. Abnahmekriterien

Die Anwendung gilt erst als fertig, wenn folgende Funktionen tatsächlich getestet wurden:

1. Nutzer können Accounts erstellen.
2. Jeder Account bekommt einen individuellen Recovery-Code.
3. Recovery-Codes funktionieren mehrfach und auf anderen Geräten.
4. Nutzer können eindeutige @-Tags verwenden.
5. Nutzer können sich gegenseitig finden und verbinden.
6. Das Tagesziel wird automatisch korrekt berechnet.
7. Die Zeitzone bleibt dauerhaft UTC+01:00.
8. Der Countdown stimmt mit der Serverzeit überein.
9. Die Kamera kann echte Push-ups erkennen und zählen.
10. Ein abgeschlossenes Tagesziel wird dauerhaft gespeichert.
11. Nicht abgeschlossene Tagesziele führen automatisch zum Ausscheiden.
12. Ausgeschiedene Accounts können nicht wieder teilnehmen.
13. Die globale Teilnehmerübersicht funktioniert.
14. Mehrere erfolgreiche Teilnehmer können gleichzeitig Gewinner werden.
15. Die Anwendung funktioniert auf Smartphone, Tablet und Desktop.

Erstelle sinnvolle Tests für die Challenge-Logik. Insbesondere müssen Jahreswechsel, Schaltjahre, Mitternacht, Zeitzonen und Ausscheidungszeitpunkte getestet werden.

---

# 20. Arbeitsauftrag

Beginne mit einer kurzen technischen Planung und einer sinnvollen Projektstruktur.

Anschließend entwickelst du die Anwendung vollständig.

Priorisiere echte Funktionalität vor optischen Spielereien.

Verwende keine Fake-Daten, keine simulierten Trainings und keine funktionslosen Buttons.

Wenn eine Funktion technisch noch nicht vollständig implementiert werden kann, kennzeichne sie klar und täusche keine Funktionalität vor.

Baue zuerst ein zuverlässiges Challenge- und Account-System und integriere anschließend die Kameraerkennung.

**Das Endprodukt soll eine echte, nutzbare Web-App sein, die eine komplette Jahres-Challenge mit Freunden ermöglicht.**

# OneMore

**365 DAYS. ONE MORE EVERY DAY. NO SECOND CHANCES.**
