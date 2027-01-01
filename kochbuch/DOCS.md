# Kochbuch

## Installieren mit Home Assistant OS

Der Raspberry Pi braucht ein 64-Bit-System.

1. In Home Assistant unter **Einstellungen > Apps** die App **Samba share** installieren und starten.
2. Am Computer die Netzwerkfreigabe des Home Assistant öffnen und den ganzen Ordner `kochbuch` in den Ordner `local_apps` kopieren. Je nach Version heißt dieser Ordner `addons`.
3. Im App-Store oben rechts im Menü **Nach Updates suchen** wählen und die Seite neu laden. Unter **Lokale Apps** erscheint **Kochbuch**.
4. **Installieren** und danach **Starten**. Der erste Aufbau braucht Internet und dauert auf dem Raspberry Pi einige Minuten.
5. **In Seitenleiste anzeigen** einschalten.

## Auf den Homescreen legen

Im Heimnetz `http://ADRESSE-DES-HOME-ASSISTANT:8099` im Browser öffnen.

- **iPhone:** in Safari auf Teilen und dann **Zum Home-Bildschirm** tippen.
- **Android:** im Chrome-Menü **Zum Startbildschirm hinzufügen** wählen. Ohne HTTPS entsteht dort nur eine Verknüpfung.

## Rezepte importieren

Tippe auf **+ Rezept**. Jeder Import öffnet einen Vorschlag, den du prüfst und dann speicherst.

- **Link:** Viele Rezeptseiten lassen sich direkt übernehmen, ohne KI.
- **Foto oder Text:** Dafür braucht Home Assistant einen KI-Dienst, der Bilder lesen kann, zum Beispiel Google Gemini oder OpenAI. Einrichten unter **Einstellungen > Geräte & Dienste > Integration hinzufügen**. Gibt es mehrere, wähle unter **Einstellungen > System > KI** den Dienst für die Datengenerierung.

Nur wenn du ein Foto oder einen Text auswerten lässt, geht dieses Material an den gewählten Anbieter. Bei einem fertigen Gericht sind Zutaten und Mengen geschätzt.

## Timer auf dem Handy

Wähle unter **Mehr > Timer** dein Handy. Timer, die du auf diesem Gerät startest, melden sich dann über die App von Home Assistant, auch bei gesperrtem Bildschirm. Darunter legst du fest, was passiert, wenn die Zeit um ist:

- **Eine Meldung:** Die Restzeit läuft auf dem Sperrbildschirm und in der Dynamic Island, am Ende kommt eine Meldung mit Ton.
- **Island klingelt:** Statt der Meldung klappt die Dynamic Island auf und klingelt einmal. Nach rund 10 Sekunden verschwindet sie von selbst. Ist das iPhone stumm geschaltet, vibriert es höchstens.
- **Auch wenn stumm:** Die Island klingelt, dazu kommt eine laute Meldung, auch bei stummem Handy. Dafür muss die App von Home Assistant auf dem iPhone kritische Hinweise senden dürfen.
- **Ohne Countdown:** Es kommt nur am Ende eine Meldung.

Mit **Ausprobieren** prüfst du es. Solange die App von Home Assistant offen ist, zeigt iOS die Island nicht an.

Tippst du auf die Island, öffnet sich das Kochbuch in der App von Home Assistant.

Der Countdown braucht Home Assistant ab 2026.7, iOS ab 17.2 und in den iPhone-Einstellungen erlaubte Live-Aktivitäten für die App von Home Assistant. Beim Pizzateig erscheint immer nur der nächste Schritt. iOS zeigt einen Countdown höchstens 8 Stunden, bei längeren Timern kommt er deshalb erst in der letzten Stunde. Auf dem Handy wird er mit dem Namen des Rezepts angezeigt, ohne dass du es entsperren musst.

Über die Uhr auf der Startseite oder unter **Mehr > Timer** startest du einen eigenen Timer: eine der festen Zeiten antippen oder Stunden und Minuten eintragen, auf Wunsch mit Namen. Dort siehst du auch alle Timer und Pizzateig-Erinnerungen der Familie, die an ein Handy gehen, und kannst sie beenden. Ein Tippen auf den Timer unten am Rand führt auch dorthin.

Zeiten im Rezept bis zu sieben Tagen lassen sich als Timer antippen, zum Beispiel die Ruhezeit vom Pizzateig. Das Kochbuch muss auf dem Server weiterlaufen, nach einem Neustart kennt es die Timer noch. Gemeldet werden Name des Rezepts und Schritt, die Nachricht läuft über die Push-Dienste von Home Assistant, Google und Apple.

## Nährwerte

Im Rezept schätzt **Nährwerte schätzen** Kilokalorien, Eiweiß, Kohlenhydrate und Fett pro Portion. Dafür braucht es den KI-Dienst wie beim KI-Koch, an den Anbieter gehen Name, Menge, Zutaten und Zubereitung. Die Werte sind eine grobe Schätzung und nicht für medizinische Zwecke geeignet. Änderst du Zutaten oder Portionen im Rezept, verschwinden sie, bis du neu schätzt.

## Bilder erzeugen

Fehlt ein Foto, kann die KI eins erzeugen: im Rezept über **Bild erzeugen** oder beim Bearbeiten unter dem Foto. Dafür gibt es zwei Wege:

- **Cloudflare, kostenlos:** Unter **Mehr > Rezeptbilder** einmal Account ID und API-Token eintragen, die Schritte stehen dort. Im kostenlosen Tarif reicht das Tageskontingent für rund 95 Bilder. Ist es leer, geht es am nächsten Tag weiter.
- **Google Gemini oder OpenAI über Home Assistant:** Jedes Bild kostet beim Anbieter meist ein paar Cent. Bei mehreren Diensten wählst du unter **Einstellungen > System > KI** einen für die Bilderzeugung. Anthropic kann keine Bilder erzeugen.

Ist Cloudflare eingerichtet, wird es immer zuerst benutzt. Hat Home Assistant einen KI-Dienst für Text, beschreibt der das Gericht vorher auf Englisch, damit das Bild besser passt. An die Anbieter gehen Name, Kurzbeschreibung und Zutaten des Rezepts. Der Zugang zu Cloudflare liegt nur im Kochbuch auf eurem Gerät und in den Backups von Home Assistant, nicht in der Datei unter **Mehr > Sicherung**.

Das Bild zeigt, wie das Gericht aussehen könnte, nicht euer eigenes.

## KI-Koch

Unter **KI-Koch** tippst du ein, worauf ihr Lust habt oder was zu Hause ist, und bekommst ein passendes Rezept. Du kannst es anpassen lassen, einen anderen Vorschlag holen oder es mit **Ins Kochbuch** speichern. Gespeichert wird nichts von selbst.

Dafür braucht es denselben KI-Dienst wie für Fotos und Text, hier reicht auch einer ohne Bilder. An den Anbieter gehen nur deine Eingabe, die Vorgaben, frühere Vorschläge aus demselben Wunsch und die Liste eurer Vorräte aus dem Einkauf. Mengen und Zeiten sind nicht nachgekocht. Prüfe bei Allergien die Zutaten selbst.

## Weiterkochen

Schließt du die Kochansicht, merkt sich das Handy den Schritt und die Portionen. Auf der Übersicht, auf der Pizza-Seite und im Rezept steht dann **Weiter bei Schritt …**. War die Kochansicht noch offen, als du die App geschlossen hast, öffnet sie sich beim nächsten Start von selbst, bis zu 12 Stunden lang. Der Hinweis verschwindet nach dem letzten Schritt, mit dem Kreuz daneben oder nach vier Tagen.

Solange die Kochansicht oder die Waage offen ist, bleibt das Display an. Über HTTPS erledigt das der Browser selbst. Ohne HTTPS läuft dafür unsichtbar ein schwarzes Bild ohne Ton mit, das das Gerät nicht verlässt.

## Sichere Verbindung (HTTPS)

Unter **Mehr > Sichere Verbindung** richtest du HTTPS im Heimnetz ein, einmal je Handy. Das Kochbuch erstellt dafür ein eigenes Zertifikat. Du lädst es in Safari, installierst es in den iPhone-Einstellungen und schaltest es unter **Allgemein > Info > Zertifikatsvertrauenseinstellungen** ein ([Apple](https://support.apple.com/102390)). Danach legst du das Kochbuch unter der neuen Adresse, die mit `https://` beginnt, neu auf den Homescreen.

Beide Adressen funktionieren weiter und nutzen denselben Port. Das Zertifikat gilt nur für Adressen im Heimnetz. Der Schlüssel liegt im Datenordner der App und damit auch in den Backups von Home Assistant, aber nicht in der Sicherung, die du im Kochbuch herunterlädst. Bekommt Home Assistant eine andere Adresse, öffne die Seite unter der neuen Adresse noch einmal, ein neues Zertifikat fürs Handy ist dafür nicht nötig.

## Pizzaofen

Das Kochbuch zeigt die Temperatur deines Ofens auf dem Sperrbildschirm und in der Dynamic Island. Solange der Ofen aufheizt, ist die Karte gelb. Ist die Wunschtemperatur erreicht, meldet sich das Handy, die Karte wird rot und der eingestellte Timer startet von selbst.

Für das **Ooni Digital Temperature Hub** braucht Home Assistant eine [Erweiterung über HACS](https://github.com/RookieIVG/ha-ooni). Sie kommt nicht von uns und auch nicht von Ooni. Jedes andere Thermometer mit einem Sensor in °C oder °F geht auch.

1. In HACS über das Menü oben rechts **Benutzerdefinierte Repositories** `https://github.com/RookieIVG/ha-ooni` als **Integration** hinzufügen, installieren und Home Assistant neu starten.
2. Die Ooni-App auf allen Handys ganz schließen, denn das Thermometer verbindet sich immer nur mit einem Gerät. Thermometer einschalten, dann unter **Einstellungen > Geräte & Dienste** hinzufügen.
3. Im Kochbuch **Pizza > Pizzaofen** öffnen, Wunschtemperatur und Minuten eintragen und **Auf dem Sperrbildschirm zeigen** antippen. Das Handy wählst du einmal unter **Mehr > Timer**.

Home Assistant muss das Thermometer per Bluetooth erreichen. Steht der Ofen zu weit weg, hilft ein Bluetooth-Proxy mit ESPHome in der Nähe. Der NanoC6 für die Küchenwaage kann das mit der aktuellen [waage.yaml](https://github.com/Rtz91/kochbuch/blob/main/esphome/waage.yaml) nebenbei.

Die Karte ändert sich in Schritten von etwa 10 °C und frühestens alle 30 Sekunden, weil Apple und Home Assistant die Zahl der Meldungen begrenzen. Genauer und schneller siehst du die Temperatur im Kochbuch. Ohne Messwert endet die Anzeige nach 30 Minuten, sonst nach 8 Stunden. Die Dynamic Island bleibt immer schwarz, das gibt Apple vor.

## Küchenwaage

Eine Bluetooth-Waage zeigt beim Kochen live an, wie viel noch fehlt. Eingebunden wird sie in Home Assistant, das Kochbuch liest nur den Gewichtssensor. Damit geht jede Waage, die dort einen Sensor in g, kg, oz oder lb liefert.

1. Waage in Home Assistant einrichten. Die HOTO Smart Kitchen Scale QWCFC001 liest ein M5Stack NanoC6 mit ESPHome aus, die Konfiguration dafür ist [waage.yaml](https://github.com/Rtz91/kochbuch/blob/main/esphome/waage.yaml). Ohne NanoC6 gibt es eine [Erweiterung über HACS](https://github.com/osnwt/ha-hoto-scale-integration), sie kommt nicht von uns.
2. Im Kochbuch unter **Mehr > Küchenwaage** den Sensor wählen.
3. Die **Waage** oben auf der Startseite zeigt das Gewicht groß an. **Auf null** zieht die Schüssel ab, mit einem Zielgewicht siehst du, wie viel noch fehlt.
4. Beim Kochen unter den Zutaten auf **Abwiegen** tippen. Vorher die Schüssel auf die Waage stellen, sonst danach **Auf null** tippen.

Hast du zusätzlich eine Feinwaage, wähle sie unter **Mehr > Küchenwaage** als **Feinwaage für kleine Mengen**. Beim Abwiegen nimmt das Kochbuch sie von selbst für alles bis 30 g, zum Beispiel Hefe und Salz, und sagt dir, welche Waage dran ist. In der Ansicht **Waage** schaltest du oben zwischen beiden um.

**Nächste Zutat** zählt wieder ab null, die Schüssel kann also stehen bleiben. Milliliter wiegt das Kochbuch nur bei Wasser, Milch, Sahne und Brühe, dort entspricht 1 ml etwa 1 g.

## Pizzateig-Rechner

Der Reiter **Pizza** sammelt alles rund um Pizza: deinen zuletzt eingestellten Teig, den nächsten Schritt vom Zeitplan, solange Erinnerungen dafür eingeschaltet sind (Antippen zeigt den ganzen Ablauf, dort beendest du ihn auch), und alle Rezepte mit „Pizza“ im Namen, in den Kategorien oder den Stichworten. Bei Teigen stehen Hydration und Führung dabei, gelesen aus Zutaten und Text. **Teig berechnen** öffnet den Rechner. Er bestimmt Mehl, Wasser, Salz und Hefe oder Sauerteig nach Anzahl, Hydration und Gehzeit, immer für neapolitanische Pizza, und legt auf Wunsch ein Rezept daraus an. Mit **Stunden wählen** stellst du drei Zeiten einzeln ein: Ruhen nach dem Kneten, Kühlschrank und draußen vor dem Backen, jeweils 0 bis 48 Stunden. Darunter steht die Summe, und die Hefe richtet sich nach allen drei Zeiten. **1 Tag kühl** und **2 Tage kühl** sind feste Vorgaben mit 1 Stunde Ruhe und 3 Stunden draußen. Bei Teigen ohne Kühlschrank passt er die Hefe an die Temperatur in der Küche an. Unter **Mehr > Küchentemperatur** wählst du dafür einen Temperatursensor oder ein Thermostat aus Home Assistant, dann übernimmt der Rechner den Messwert. Du kannst ihn trotzdem von Hand ändern. Hefe, Wasser, Salz und Öl stehen in Prozent vom Mehl. Zur Hefe zeigt er eine Empfehlung, die du mit Plus und Minus oder durch Eintippen änderst. Bei einer anderen Gehzeit, Hefeart oder Temperatur gilt wieder die neue Empfehlung.

Mit **Nach Uhrzeit** gibst du an, wann du den Teig ansetzt und wann er fertig sein soll. Der Rechner entscheidet dann, ob der Teig in der Küche oder im Kühlschrank geht, passt die Hefe an und zeigt einen Zeitplan. **Aufs Handy erinnern** meldet jeden Schritt über die App von Home Assistant, das Handy wählst du unter **Mehr > Timer**. Möglich sind rund 2 Stunden bis 4 Tage. Die Hefemengen sind gerechnete Richtwerte.

Bei der Teigführung hast du drei Möglichkeiten:

- **Direkt:** Alle Zutaten kommen auf einmal zusammen.
- **Autolyse:** Mehl und Wasser ruhen zuerst 10 bis 60 Minuten ohne Hefe und Salz, voreingestellt sind 20. Ein Zehntel vom Wasser steht als eigene Zutat im Rezept und kommt erst danach mit der Hefe dazu.
- **Biga:** Ein fester Vorteig mit 45 % Wasser und der ganzen Hefe reift 12 bis 24 Stunden. Du stellst ein, wie viel vom Mehl hineinkommt, voreingestellt ist die Hälfte. Der Rechner zeigt die Mengen für Biga und Hauptteig getrennt. Biga gibt es mit Hefe, nicht mit Sauerteig, und sie braucht vor dem Kneten 12 bis 24 Stunden.

Temperatur und Backzeit im Rezept gelten für einen Pizzaofen. Unter **Erweitert** stellst du jede Knetrunde und jede Pause einzeln ein, zum Beispiel 5 Minuten kneten, 15 Minuten Pause, 8 Minuten kneten.

## Einkaufsliste

**Auf die Einkaufsliste** in einem Rezept schickt die Zutaten an eine To-do-Liste in Home Assistant, passend zur gewählten Portionszahl. Was schon auf der Liste steht, wird ergänzt statt doppelt eingetragen. Unter **Einkauf** siehst du die Liste nach Supermarkt-Abteilungen sortiert, hakst ab und trägst Eigenes ein, zum Beispiel „2 l Milch“. Mit dem Stift änderst du Name, Menge und Abteilung, die Abteilung merkt sich das Kochbuch. Unter **Vorräte festlegen** steht, was ihr immer da habt. Was ihr öfter eintragt, erscheint als Vorschlag unter **Oft gekauft**. Über **Bearbeiten** nimmst du Vorschläge heraus.

 Gibt es mehrere Listen, wählst du unter **Mehr** einmal die richtige. Gibt es noch keine, lege in Home Assistant unter **To-do-Listen** eine mit dem Namen „Einkaufsliste“ an.

### Ohne Verbindung einkaufen

Im Laden zeigt **Einkauf** den letzten Stand von zu Hause. Du kannst abhaken, eintragen, ändern und löschen. Die Änderungen bleiben auf dem Handy und gehen an Home Assistant, sobald du das Kochbuch im Heimnetz wieder öffnest. Von selbst im Hintergrund geht das auf dem iPhone nicht. Hat zu Hause jemand etwas anderes geändert, bleibt beides erhalten. Beim selben Eintrag gilt, was zuletzt übertragen wurde.

Hat euer Home Assistant einen Fernzugriff, geht es unterwegs auch live: **Live in Home Assistant öffnen** im Hinweis über der Liste öffnet das Kochbuch in der Home-Assistant-App. Dafür muss es dort in der Seitenleiste stehen. Was du vorher ohne Verbindung geändert hast, wartet weiter auf diesem Handy, bis du das Kochbuch zu Hause über den Homescreen öffnest.

Damit sich das Kochbuch unterwegs überhaupt öffnen lässt, braucht es die **Sichere Verbindung (HTTPS)** und das Symbol auf dem Homescreen, das mit dieser Adresse angelegt wurde. Öffne es zu Hause einmal, damit es sich die Seite und die Liste merkt.

### Zettel und Screenshots auswerten

Unter **Einkauf** oder **KI-Koch** wählst du ein Foto vom Einkaufszettel, einen Screenshot oder fügst Text ein. Die erkannten Artikel prüfst du zuerst, danach kommen sie auf die Liste. Bilder brauchen einen KI-Dienst in Home Assistant, der Bilder lesen kann. Text mit einem Artikel pro Zeile geht auch ohne.

### Abgleich mit Apple Erinnerungen

Füge in Home Assistant (ab 2026.10, besser 2026.11) unter **Einstellungen > Geräte & Dienste** die Integration **Apple iCloud** hinzu und wähle dann im Kochbuch unter **Mehr** die gewünschte Liste. Schalte **Reminders Sync** in der Home-Assistant-App aus, sonst können Einträge doppelt erscheinen.

Was du im Kochbuch änderst, geht sofort an Apple. In der Gegenrichtung fragt Home Assistant von sich aus alle fünf Minuten nach. Ist **Einkauf** geöffnet, stößt das Kochbuch das beim Öffnen und danach jede Minute an.

## Wochenplan

Unter **Woche** verteilst du Gerichte auf Tage. **Einkaufsliste daraus machen** fasst gleiche Zutaten aller Gerichte zusammen, die in der Woche noch kommen.

## Aussehen

Unter **Mehr > Aussehen** wählst du **Automatisch**, **Hell** oder **Dunkel**. Die Wahl gilt nur auf dem Gerät, auf dem du sie triffst.

### Reiter anordnen und ausblenden

Unter **Mehr > Reiter unten** bringst du die Reiter mit den Pfeilen in deine Reihenfolge und blendest mit dem Haken aus, was du nicht brauchst. Ausgeblendete Bereiche stehen oben unter **Mehr** und lassen sich dort weiter öffnen. **Mehr** selbst bleibt immer sichtbar. Beim Öffnen startet das Kochbuch weiter mit den Rezepten. Die Einstellung gilt nur auf dem Gerät, auf dem du sie triffst.

## Papierkorb

Gelöschte Rezepte liegen 30 Tage unter **Mehr > Papierkorb**.

## Familien-PIN

Ohne PIN kann jeder im Heimnetz über Port 8099 Rezepte ansehen, ändern und löschen. Öffne das Kochbuch über die Seitenleiste von Home Assistant und lege unter **Mehr** eine PIN fest. Jedes Gerät fragt auf der Website einmal danach. In der Seitenleiste braucht es keine PIN, weil Home Assistant dort schon die Anmeldung prüft. Eine vergessene PIN legst du auf demselben Weg neu fest.

## Sicherung und Umzug

Unter **Mehr > Sicherung** lädst du alles als eine Datei herunter, am besten auf der Website im Browser. Beim Einspielen kommen fehlende Rezepte dazu, vorhandene bleiben unverändert.

## Aktualisieren

Den Inhalt des neuen Ordners `kochbuch` in den vorhandenen Ordner in `local_apps` (oder `addons`) kopieren und alles ersetzen, im App-Store **Nach Updates suchen** wählen und beim Kochbuch auf **Aktualisieren** tippen. Die Rezepte bleiben erhalten, solange die App nicht deinstalliert wird.

## Gut zu wissen

- Rezepte und Bilder liegen auf dem eigenen Gerät und sind in den Backups von Home Assistant enthalten.
- Gib Port 8099 nicht im Router frei, auch nicht mit PIN. Du kannst ihn in der App unter **Konfiguration** abschalten, dann geht es nur noch über Home Assistant.
- Bildschirm-wach-halten beim Kochen und das Lesen ohne Verbindung erlauben Browser nur über HTTPS.
- Ohne ausgewähltes Handy klingelt ein Timer nur, solange das Kochbuch geöffnet und der Bildschirm an ist.
