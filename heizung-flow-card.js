/*
 * Heizung Flow Card – Heizungs-Flussdiagramm mit Puffer in der Mitte
 * für Home Assistant (Stil angelehnt an power-flow-card-plus).
 * Persönliche Entitäten stehen nur in der Dashboard-Konfiguration.
 */
const HFC_VERSION = "0.5.2";

const HFC_COLORS = {
  solar: "#7bc96f",
  kessel: "#e5735b",
  puffer: "#f0a34a",
  heizkreis: "#f0a34a",
  ww: "#c77ddb",
  inactive: "rgba(189,189,189,0.35)",
};

// Geometrie in px bei voller Breite (500 px), skaliert proportional
const G_WIDE = {
  w: 500,
  h: 440,
  labelW: 120,
  labelAbove: 20,
  infoW: 160,
  infoTop: 44,
  solar: { x: 250, y: 70, r: 46 },
  kessel: { x: 74, y: 222, r: 46 },
  puffer: { x: 250, y: 222, r: 62 },
  heizkreis: { x: 426, y: 222, r: 46 },
  ww: { x: 250, y: 374, r: 46 },
};

// Schmale Karten (Handy): größere Kreise, gleiche Anordnung
const G_NARROW = {
  w: 500,
  h: 520,
  labelW: 160,
  labelAbove: 30,
  infoW: 180,
  infoTop: 54,
  solar: { x: 250, y: 100, r: 60 },
  kessel: { x: 62, y: 264, r: 60 },
  puffer: { x: 250, y: 264, r: 74 },
  heizkreis: { x: 438, y: 264, r: 60 },
  ww: { x: 250, y: 434, r: 60 },
};

const NARROW_BELOW = 450; // px Innenbreite

let G = G_WIDE;

// Kurzformen für lange Kesselzustände
const KESSEL_KURZ = {
  Betriebsbereit: "Bereit",
  "Kessel aus": "Aus",
  Vorbereitung: "Vorber.",
};

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

class HeizungFlowCard extends HTMLElement {
  setConfig(config) {
    if (!config || !config.entities) {
      throw new Error("heizung-flow-card: 'entities' fehlt in der Konfiguration");
    }
    this._config = {
      netto_schwelle: 0.2,
      puffer_liter: 800,
      ...config,
    };
    this._sig = null;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this.shadowRoot.addEventListener("click", (ev) => {
        const el = ev.composedPath().find((n) => n.dataset && n.dataset.entity);
        if (el) this._moreInfo(el.dataset.entity);
      });
    }
    if (this._hass) this._render();
  }

  set hass(hass) {
    this._hass = hass;
    const ents = [
      ...Object.values(this._config?.entities || {}),
      ...this._infoList("infos_links").map((i) => i.entity),
      ...this._infoList("infos_rechts").map((i) => i.entity),
    ];
    const sig = ents.map((e) => (hass.states[e] ? hass.states[e].state : "x")).join("|");
    if (sig === this._sig) return;
    this._sig = sig;
    this._render();
  }

  getCardSize() {
    return 6;
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }

  static getStubConfig() {
    return { entities: {} };
  }

  // ---------- Helfer ----------
  _infoList(key) {
    const l = this._config?.[key];
    return Array.isArray(l) ? l.filter((i) => i && i.entity) : [];
  }

  _fmtEntity(id) {
    const st = this._hass.states[id];
    if (!st || st.state === "unavailable" || st.state === "unknown") return "–";
    if (typeof this._hass.formatEntityState === "function") return this._hass.formatEntityState(st);
    const u = st.attributes.unit_of_measurement;
    return u ? `${st.state} ${u}` : st.state;
  }

  _infoBlock(key, side) {
    const items = this._infoList(key);
    if (!items.length) return "";
    const N = side === "left" ? G.kessel : G.heizkreis;
    // exakt mittig unter dem Kreis (x) und auf Höhe der Warmwasser-Mitte (y)
    const cx = N.x;
    const cy = G.ww.y;
    const rows = items
      .map((i) => {
        const name = i.name || this._hass.states[i.entity]?.attributes?.friendly_name || i.entity;
        return `<div class="info" data-entity="${esc(i.entity)}"><div class="iname">${esc(name)}</div><div class="ival">${esc(this._fmtEntity(i.entity))}</div></div>`;
      })
      .join("");
    return `<div class="infos" style="left:${(cx / G.w) * 100}%;top:${(cy / G.h) * 100}%;">${rows}</div>`;
  }
  _e(key) {
    return this._config.entities[key];
  }

  _num(key) {
    const id = this._e(key);
    const st = id && this._hass.states[id];
    if (!st) return null;
    const v = parseFloat(st.state);
    return Number.isFinite(v) ? v : null;
  }

  _str(key) {
    const id = this._e(key);
    const st = id && this._hass.states[id];
    if (!st || st.state === "unavailable" || st.state === "unknown") return null;
    return st.state;
  }

  _active(key) {
    const s = this._str(key);
    if (s === null) return false;
    if (s === "on") return true;
    const v = parseFloat(s);
    return Number.isFinite(v) && v > 0;
  }

  _fmt(v, digits = 0) {
    if (v === null || v === undefined) return "–";
    const lang = this._hass?.locale?.language || "de";
    return v.toLocaleString(lang, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  _tempColor(t) {
    // 25 °C blau → 45 °C orange → 65 °C rot
    if (t === null) return "rgba(120,120,120,0.25)";
    const stops = [
      [25, [110, 168, 254]],
      [45, [240, 163, 74]],
      [65, [229, 83, 75]],
    ];
    if (t <= stops[0][0]) return `rgba(${stops[0][1].join(",")},0.38)`;
    if (t >= stops[2][0]) return `rgba(${stops[2][1].join(",")},0.38)`;
    const [a, b] = t < stops[1][0] ? [stops[0], stops[1]] : [stops[1], stops[2]];
    const f = (t - a[0]) / (b[0] - a[0]);
    const c = a[1].map((x, i) => Math.round(x + (b[1][i] - x) * f));
    return `rgba(${c.join(",")},0.38)`;
  }

  _moreInfo(entityId) {
    const ev = new Event("hass-more-info", { bubbles: true, composed: true });
    ev.detail = { entityId };
    this.dispatchEvent(ev);
  }

  // ---------- Zeichnen ----------
  _line(id, d, color, active, dashed = false) {
    const stroke = active ? color : HFC_COLORS.inactive;
    const dash = dashed ? 'stroke-dasharray="3 5"' : "";
    const dot = active
      ? `<circle r="3" fill="${color}"><animateMotion dur="2.2s" repeatCount="indefinite" path="${d}"/></circle>`
      : "";
    return `<path id="${id}" d="${d}" fill="none" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" ${dash}/>${dot}`;
  }

  _pos(n) {
    // Mittelpunkt + Durchmesser in % des Containers
    return `left:${((n.x - n.r) / G.w) * 100}%;top:${((n.y - n.r) / G.h) * 100}%;width:${((2 * n.r) / G.w) * 100}%;`;
  }

  _label(n, text, below = true) {
    const y = below ? n.y + n.r + 4 : n.y - n.r - G.labelAbove;
    const lx = Math.min(Math.max(n.x - G.labelW / 2, -12), G.w - G.labelW + 12);
    return `<div class="label" style="left:${(lx / G.w) * 100}%;top:${(y / G.h) * 100}%;width:${(G.labelW / G.w) * 100}%">${esc(text)}</div>`;
  }

  connectedCallback() {
    if (!this._ro && typeof ResizeObserver !== "undefined") {
      this._ro = new ResizeObserver(() => {
        const narrow = this._isNarrow();
        if (narrow !== this._narrow) {
          this._narrow = narrow;
          this._render();
        }
      });
    }
    this._ro?.observe(this);
  }

  disconnectedCallback() {
    this._ro?.disconnect();
  }

  _isNarrow() {
    const w = this.clientWidth || this.getBoundingClientRect().width || 0;
    return w > 0 && w - 32 < NARROW_BELOW;
  }

  _render() {
    if (!this._config || !this._hass) return;
    if (this._narrow === undefined) this._narrow = this._isNarrow();
    G = this._narrow ? G_NARROW : G_WIDE;
    const c = HFC_COLORS;

    const tOben = this._num("puffer_oben");
    const tMitte = this._num("puffer_mitte");
    const tUnten = this._num("puffer_unten");
    const energie = this._num("puffer_energie");
    const ladung = this._num("puffer_ladung");
    const netto = this._num("puffer_netto");

    const kollektor = this._num("solar_kollektor");
    const solarPumpe = this._num("solar_pumpe");
    const solarAktiv = this._active("solar_pumpe");

    const kesselTemp = this._num("kessel_temp");
    const kesselRoh = this._str("kessel_zustand");
    const kesselZustand = kesselRoh === null ? null : (KESSEL_KURZ[kesselRoh] || kesselRoh);
    const kesselAktiv = this._active("kessel_pumpe");

    const vlIst = this._num("hk_vorlauf");
    const vlSoll = this._num("hk_soll");
    const hkAktiv = this._active("hk_pumpe");

    const aussen = this._num("aussen");
    const wwTemp = this._num("ww_temp");
    const wwSoll = this._num("ww_soll");

    // Netto-Anzeige
    let nettoText = "–";
    let nettoClass = "";
    if (netto !== null) {
      if (Math.abs(netto) < this._config.netto_schwelle) {
        nettoText = "≈ 0 kW";
      } else if (netto > 0) {
        nettoText = `▲ ${this._fmt(netto, 1)} kW`;
        nettoClass = "pos";
      } else {
        nettoText = `▼ ${this._fmt(Math.abs(netto), 1)} kW`;
        nettoClass = "neg";
      }
    }

    const S = G.solar, K = G.kessel, P = G.puffer, H = G.heizkreis, W = G.ww;
    const lines = [
      this._line("l-solar", `M ${S.x} ${S.y + S.r} L ${P.x} ${P.y - P.r}`, c.solar, solarAktiv),
      this._line("l-kessel", `M ${K.x + K.r} ${K.y} L ${P.x - P.r} ${P.y}`, c.kessel, kesselAktiv),
      this._line("l-hk", `M ${P.x + P.r} ${P.y} L ${H.x - H.r} ${H.y}`, c.heizkreis, hkAktiv),
      this._line("l-ww", `M ${P.x} ${P.y + P.r} L ${W.x} ${W.y - W.r}`, c.ww, false, true),
    ].join("");

    // Ladezustand: warm (rot -> orange) hängt von oben, darunter blau (noch kalt)
    const ch = ladung === null ? null : Math.min(100, Math.max(0, ladung));
    const pufferBg = ch === null
      ? "rgba(120,120,120,0.25)"
      : ch === 0
      ? "rgba(110,168,254,0.32)"
      : `linear-gradient(to bottom,
          rgba(229,83,75,0.55) 0%,
          rgba(240,163,74,0.50) ${Math.max(0, ch - 3)}%,
          rgba(110,168,254,0.32) ${Math.min(100, ch + 3)}%,
          rgba(110,168,254,0.32) 100%)`;

    const title = this._config.title
      ? `<div class="title">${esc(this._config.title)}</div>`
      : "";

    this.shadowRoot.innerHTML = `
      <style>
        :host { display:block; }
        ha-card { padding: 16px; }
        .title { font-size: 16px; font-weight: 500; margin: 0 0 8px; }
        .wrap { container-type: inline-size; max-width: ${G.w}px; margin: 0 auto; }
        .stage { position: relative; width: 100%; aspect-ratio: ${G.w} / ${G.h}; }
        svg.lines { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
        .node { position:absolute; aspect-ratio:1; box-sizing:border-box; border-radius:50%;
                border: 2px solid; display:flex; flex-direction:column; align-items:center;
                justify-content:center; text-align:center; cursor:pointer; padding: 0; overflow: hidden;
                background: var(--card-background-color, #1c1f26); line-height:1.2; }
        .node ha-icon { --mdc-icon-size: clamp(16px, 4.8cqw, 24px); margin-bottom: 1px; }
        .val { font-size: clamp(10px, 2.6cqw, 13px); color: var(--primary-text-color); white-space: nowrap; }
        .sub { font-size: clamp(8px, 2cqw, 10px); color: var(--primary-text-color); max-width: 84%;
               overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .puffer .head { font-size: clamp(8px, 2cqw, 10px); color: var(--primary-text-color); }
        .puffer .big { font-size: clamp(12px, 3.4cqw, 17px); font-weight: 500; color: var(--primary-text-color); }
        .puffer .layers { font-size: clamp(9px, 2.3cqw, 11.5px); color: var(--primary-text-color); white-space: nowrap; }
        .puffer .head, .puffer .big { white-space: nowrap; }
        .label { position:absolute; text-align:center; font-size: clamp(9px, 2.4cqw, 12px); color: var(--primary-text-color); }
        .chip { position:absolute; top:0; font-size: clamp(9px, 2.4cqw, 12px); padding: 3px 9px; border-radius: 12px;
                background: rgba(127,127,127,0.12); color: var(--primary-text-color); cursor:pointer; white-space:nowrap; }
        .chip b { color: var(--primary-text-color); font-weight:500; }
        .chip.left { left:0; } .chip.right { right:0; }
        .pos b { color: ${c.solar}; } .neg b { color: ${c.puffer}; }
        .infos { position:absolute; display:flex; flex-direction:column; gap: clamp(4px, 1.6cqw, 8px); text-align:center; transform: translate(-50%, -50%); white-space:nowrap; }
        .info { cursor:pointer; line-height:1.25; }
        .iname { font-size: clamp(8px, 2cqw, 10px); color: var(--primary-text-color); opacity: .75; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
        .ival { font-size: clamp(10px, 2.6cqw, 13px); color: var(--primary-text-color); white-space:nowrap; }
        .narrow .node ha-icon { --mdc-icon-size: 22px; }
        .narrow .val { font-size: 14px; }
        .narrow .sub { font-size: clamp(10px, 3.3cqw, 11px); max-width: 86%; }
        .sub.mid { max-width: 94%; }
        .narrow .puffer .head { font-size: 11px; }
        .narrow .puffer .big { font-size: 17px; }
        .narrow .puffer .layers { font-size: 12px; }
        .narrow .label { font-size: 13px; }
        .narrow .chip { font-size: 12px; padding: 3px 8px; }
        .narrow .iname { font-size: 11px; }
        .narrow .ival { font-size: 14px; }
        .narrow .infos { gap: 6px; }
      </style>
      <ha-card>
        ${title}
        <div class="wrap${this._narrow ? " narrow" : ""}"><div class="stage">
          <svg class="lines" viewBox="0 0 ${G.w} ${G.h}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>

          <div class="chip left ${nettoClass}" data-entity="${esc(this._e("puffer_netto") || "")}">Puffer <b>${esc(nettoText)}</b></div>
          <div class="chip right" data-entity="${esc(this._e("aussen") || "")}">Außen <b>${this._fmt(aussen)} °C</b></div>

          ${this._label(S, "Solar", false)}
          <div class="node" style="${this._pos(S)}border-color:${c.solar}" data-entity="${esc(this._e("solar_kollektor") || "")}">
            <ha-icon icon="mdi:solar-panel-large" style="color:${c.solar}"></ha-icon>
            <div class="sub mid">Pumpe ${this._fmt(solarPumpe)} %</div>
            <div class="val">${this._fmt(kollektor)} °C</div>
          </div>

          <div class="node" style="${this._pos(K)}border-color:${kesselAktiv ? c.kessel : "rgba(189,189,189,0.5)"}" data-entity="${esc(this._e("kessel_zustand") || this._e("kessel_temp") || "")}">
            <ha-icon icon="mdi:fire" style="color:${c.kessel}"></ha-icon>
            <div class="val">${this._fmt(kesselTemp)} °C</div>
            <div class="sub">${esc(kesselZustand ?? "–")}</div>
          </div>
          ${this._label(K, "Kessel")}

          <div class="node puffer" style="${this._pos(P)}border-color:${c.puffer};background:${pufferBg}" data-entity="${esc(this._e("puffer_energie") || "")}">
            <div class="head">Puffer ${this._fmt(this._config.puffer_liter)} l</div>
            <div class="big">${this._fmt(energie, 1)} kWh</div>
            <div class="layers">${this._fmt(tOben)} · ${this._fmt(tMitte)} · ${this._fmt(tUnten)} °C</div>
            <div class="head">Ladung ${this._fmt(ladung)} %</div>
          </div>

          <div class="node" style="${this._pos(H)}border-color:${c.heizkreis}" data-entity="${esc(this._e("hk_vorlauf") || "")}">
            <ha-icon icon="mdi:heating-coil" style="color:${c.heizkreis}"></ha-icon>
            <div class="val">${this._fmt(vlIst)} °C</div>
            <div class="sub">${hkAktiv && vlSoll ? `Soll ${this._fmt(vlSoll)} °C` : hkAktiv ? "Pumpe an" : "Pumpe aus"}</div>
          </div>
          ${this._label(H, this._config.heizkreis_name || "Heizkreis")}

          <div class="node" style="${this._pos(W)}border-color:${c.ww}" data-entity="${esc(this._e("ww_temp") || "")}">
            <ha-icon icon="mdi:water-thermometer" style="color:${c.ww}"></ha-icon>
            <div class="val">${this._fmt(wwTemp)} °C</div>
            <div class="sub">Soll ${this._fmt(wwSoll)} °C</div>
          </div>
          ${this._label(W, "Warmwasser")}
          ${this._infoBlock("infos_links", "left")}
          ${this._infoBlock("infos_rechts", "right")}
        </div></div>
      </ha-card>`;
  }
}

if (!customElements.get("heizung-flow-card")) {
  customElements.define("heizung-flow-card", HeizungFlowCard);
}
window.customCards = window.customCards || [];
window.customCards.push({
  type: "heizung-flow-card",
  name: "Heizung Flow Card",
  description: "Heizungs-Flussdiagramm mit Puffer in der Mitte",
});
console.info(`%c HEIZUNG-FLOW-CARD %c ${HFC_VERSION} `, "background:#f0a34a;color:#000", "background:#333;color:#fff");
