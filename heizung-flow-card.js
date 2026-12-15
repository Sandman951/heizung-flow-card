/*
 * Heizung Flow Card – Heizungs-Flussdiagramm mit Puffer in der Mitte
 * für Home Assistant (Stil angelehnt an power-flow-card-plus).
 * Persönliche Entitäten stehen nur in der Dashboard-Konfiguration.
 */
const HFC_VERSION = "0.1.0";

const HFC_COLORS = {
  solar: "#7bc96f",
  kessel: "#e5735b",
  puffer: "#f0a34a",
  heizkreis: "#f0a34a",
  ww: "#c77ddb",
  inactive: "rgba(189,189,189,0.35)",
};

// Geometrie im viewBox 0 0 400 360
const G = {
  w: 400,
  h: 360,
  solar: { x: 200, y: 60, r: 32 },
  kessel: { x: 64, y: 180, r: 32 },
  puffer: { x: 200, y: 180, r: 48 },
  heizkreis: { x: 336, y: 180, r: 32 },
  ww: { x: 200, y: 300, r: 32 },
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
    const ents = Object.values(this._config?.entities || {});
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
      ? `<circle r="3.2" fill="${color}"><animateMotion dur="2.2s" repeatCount="indefinite" path="${d}"/></circle>`
      : "";
    return `<path id="${id}" d="${d}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" ${dash}/>${dot}`;
  }

  _pos(n) {
    // Mittelpunkt + Durchmesser in % des Containers
    return `left:${((n.x - n.r) / G.w) * 100}%;top:${((n.y - n.r) / G.h) * 100}%;width:${((2 * n.r) / G.w) * 100}%;`;
  }

  _label(n, text, below = true) {
    const y = below ? n.y + n.r + 6 : n.y - n.r - 18;
    return `<div class="label" style="left:${((n.x - 60) / G.w) * 100}%;top:${(y / G.h) * 100}%;width:${(120 / G.w) * 100}%">${esc(text)}</div>`;
  }

  _render() {
    if (!this._config || !this._hass) return;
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
    const kesselZustand = this._str("kessel_zustand");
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

    const pufferBg = `linear-gradient(to bottom,
      ${this._tempColor(tOben)} 0%, ${this._tempColor(tOben)} 33.3%,
      ${this._tempColor(tMitte)} 33.3%, ${this._tempColor(tMitte)} 66.6%,
      ${this._tempColor(tUnten)} 66.6%, ${this._tempColor(tUnten)} 100%)`;

    const title = this._config.title
      ? `<div class="title">${esc(this._config.title)}</div>`
      : "";

    this.shadowRoot.innerHTML = `
      <style>
        :host { display:block; }
        ha-card { padding: 12px 16px 16px; }
        .title { font-size: 16px; font-weight: 500; margin: 4px 0 8px; }
        .wrap { container-type: inline-size; max-width: 560px; margin: 0 auto; }
        .stage { position: relative; width: 100%; aspect-ratio: ${G.w} / ${G.h}; }
        svg.lines { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
        .node { position:absolute; aspect-ratio:1; box-sizing:border-box; border-radius:50%;
                border: 0.6cqw solid; display:flex; flex-direction:column; align-items:center;
                justify-content:center; text-align:center; cursor:pointer;
                background: var(--card-background-color, #1c1f26); line-height:1.15; }
        .node ha-icon { --mdc-icon-size: 5.2cqw; margin-bottom: 0.4cqw; }
        .val { font-size: 3.6cqw; color: var(--primary-text-color); }
        .sub { font-size: 2.3cqw; color: var(--secondary-text-color); max-width: 86%;
               overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .puffer { border-width: 0.8cqw; }
        .puffer .head { font-size: 2.6cqw; color: var(--secondary-text-color); }
        .puffer .big { font-size: 5cqw; font-weight: 500; color: var(--primary-text-color); }
        .puffer .layers { font-size: 2.8cqw; color: var(--primary-text-color); }
        .label { position:absolute; text-align:center; font-size: 3cqw; color: var(--secondary-text-color); }
        .chip { position:absolute; top:0; font-size: 3cqw; padding: 0.8cqw 2cqw; border-radius: 4cqw;
                background: rgba(127,127,127,0.12); color: var(--secondary-text-color); cursor:pointer; white-space:nowrap; }
        .chip b { color: var(--primary-text-color); font-weight:500; }
        .chip.left { left:0; } .chip.right { right:0; }
        .pos b { color: ${c.solar}; } .neg b { color: ${c.puffer}; }
      </style>
      <ha-card>
        ${title}
        <div class="wrap"><div class="stage">
          <svg class="lines" viewBox="0 0 ${G.w} ${G.h}" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>

          <div class="chip left ${nettoClass}" data-entity="${esc(this._e("puffer_netto") || "")}">Puffer <b>${esc(nettoText)}</b></div>
          <div class="chip right" data-entity="${esc(this._e("aussen") || "")}">Außen <b>${this._fmt(aussen)} °C</b></div>

          ${this._label(S, "Solar", false)}
          <div class="node" style="${this._pos(S)}border-color:${c.solar}" data-entity="${esc(this._e("solar_kollektor") || "")}">
            <ha-icon icon="mdi:solar-panel-large" style="color:${c.solar}"></ha-icon>
            <div class="val">${this._fmt(kollektor)} °C</div>
            <div class="sub">Pumpe ${this._fmt(solarPumpe)} %</div>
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
            <div class="sub">Soll ${this._fmt(vlSoll)} · ${hkAktiv ? "an" : "aus"}</div>
          </div>
          ${this._label(H, this._config.heizkreis_name || "Heizkreis")}

          <div class="node" style="${this._pos(W)}border-color:${c.ww}" data-entity="${esc(this._e("ww_temp") || "")}">
            <ha-icon icon="mdi:water-thermometer" style="color:${c.ww}"></ha-icon>
            <div class="val">${this._fmt(wwTemp)} °C</div>
            <div class="sub">Soll ${this._fmt(wwSoll)} °C</div>
          </div>
          ${this._label(W, "Warmwasser")}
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
