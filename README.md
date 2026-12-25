# Kochbuch für Home Assistant

Ein Familien-Kochbuch, das nur im eigenen Heimnetz läuft: Rezepte mit Bildern, Kochansicht mit Timern, Einkaufsliste, Wochenplan, Pizzateig-Rechner und Rezeptideen von der KI. Rezepte und Fotos bleiben auf dem eigenen Gerät und sind nicht Teil dieses Projekts.

## Installieren

1. In Home Assistant **Einstellungen > Apps > App-Store** öffnen und oben rechts im Menü **Repositories** wählen.
2. `https://github.com/Rtz91/kochbuch` hinzufügen.
3. **Kochbuch** installieren und starten.

Neue Versionen erscheinen danach von selbst unter **Einstellungen > Updates**.

## Umzug von der von Hand kopierten App

Home Assistant behandelt beide als verschiedene Apps mit getrennten Daten. Deshalb in dieser Reihenfolge:

1. Im alten Kochbuch (ab Version 0.7.0) auf der Website unter **Mehr > Sicherung** alles herunterladen.
2. Das alte Kochbuch stoppen, aber noch nicht deinstallieren. Beide benutzen denselben Port.
3. Das neue Kochbuch installieren, starten und dort die Sicherung einspielen.
4. Prüfen, ob alle Rezepte da sind. Erst dann das alte Kochbuch deinstallieren.
5. Familien-PIN und Einkaufsliste neu einstellen, denn sie sind nicht Teil der Sicherung.

Mehr dazu in der [Anleitung](kochbuch/DOCS.md).
