# Heizung Flow Card

Heizungs-Flussdiagramm für Home Assistant mit dem Pufferspeicher in der Mitte – optisch angelehnt an die power-flow-card-plus.

- Puffer in der Mitte: Wärmeinhalt, drei Schichttemperaturen (als Farbverlauf), Ladezustand
- Solar, Kessel, Heizkreis und Warmwasser rundherum
- Linien leuchten und ein Punkt läuft nur, wenn die jeweilige Pumpe aktiv ist (Zahl > 0 oder `on`)
- Netto-Leistung des Puffers als Chip (▲ lädt / ▼ entlädt, unter der Schwelle „≈ 0 kW“)
- Tippen auf einen Kreis oder Chip öffnet das Detailfenster

## Installation

Marketplace/HACS → Benutzerdefinierte Repositories → dieses Repo, Kategorie **Dashboard**.

## Konfiguration

```yaml
type: custom:heizung-flow-card
title: Heizungsfluss            # optional
heizkreis_name: Fußbodenheizung # optional, Standard „Heizkreis“
puffer_liter: 800               # optional, nur Anzeige
netto_schwelle: 0.2             # optional, kW
entities:
  puffer_oben: sensor.xxx
  puffer_mitte: sensor.xxx
  puffer_unten: sensor.xxx
  puffer_energie: sensor.xxx    # kWh
  puffer_ladung: sensor.xxx     # %
  puffer_netto: sensor.xxx      # kW (z. B. Ableitungs-Helfer auf puffer_energie)
  solar_kollektor: sensor.xxx
  solar_pumpe: sensor.xxx       # % oder on/off
  kessel_temp: sensor.xxx
  kessel_zustand: sensor.xxx
  kessel_pumpe: sensor.xxx      # Pufferpumpe, > 0 = Kessel lädt
  hk_vorlauf: sensor.xxx
  hk_soll: sensor.xxx
  hk_pumpe: binary_sensor.xxx
  aussen: sensor.xxx
  ww_temp: sensor.xxx
  ww_soll: number.xxx
```

Zusätzliche Werte links/rechts neben Warmwasser (optional, je bis zu 2–3 Einträge):

```yaml
infos_links:
  - entity: sensor.xxx
    name: Solar heute
infos_rechts:
  - entity: sensor.xxx
    name: Laufzeit heute
```

Die Werte werden wie im übrigen Dashboard formatiert (Einheit, Nachkommastellen, Dauer).

Alle Einträge sind optional; fehlende Werte werden als „–“ angezeigt.
