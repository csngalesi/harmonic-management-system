/**
 * HMS — Análise Harmônica  v1
 * Filtros iguais ao Treino Aleatório + filtro de GRAUS (bolas coloridas).
 * Lista as músicas que satisfazem os filtros: Música | Tom | Graus | Harmonia funcional.
 */
(function () {
    "use strict";

    const esc = s => String(s || "")
        .replace(/&/g,"&amp;").replace(/</g,"&lt;")
        .replace(/>/g,"&gt;").replace(/"/g,"&quot;");

    const FLAG_LBL = ["Sem flag","Verde","Amarelo","Vermelho","Azul","Roxo","Outro"];
    const DEG_COLORS = { "1":"#ef4444","2":"#eab308","b3o":"#86efac","3":"#16a34a","4":"#795548",
                         "5":"#2563eb","5.5":"#f97316","6":"#f472b6","7":"#6b7280","1b":"#881337" };
    const DEG_ORDER = ["1","2","b3o","3","4","5","5.5","6","7","1b"];

    const _st = {
        setlists: [], allSongs: [], memberMap: {}, fetchedSlIds: new Set(),
        degCache: new Map(),
        filters: {
            setlistIds: new Set(), keys: new Set(), flags: new Set(), degrees: new Set(),
            harm: null, letra: null, link: null, keyMode: null,
            sort: "key",
        },
    };

    // ── Extrai graus (conjunto + sequência em ordem de aparição, com !m!/!M!) ──
    function _songInfo(song) {
        const str = song.harmony_str || "";
        const c = _st.degCache.get(song.id);
        if (c && c.str === str) return c;
        const set = new Set();
        const seq = [];          // itens: "1".."7" | "5.5" | "!m!" | "!M!"
        let seen = new Set();    // reinicia a cada modulação
        const HE = window.HarmonyEngine;
        const all = [];          // todas as ocorrências (para similaridade)
        const add = d => { set.add(d); all.push(d); if (!seen.has(d)) { seen.add(d); seq.push(d); } };
        const walk = toks => {
            for (const t of toks || []) {
                if (t.type === "CHORD") {
                    const m = String(t.value).match(/^[b#]?([1-7])/);
                    if (/^b3o/.test(String(t.value))) add("b3o");
                    else if (m) add(m[1]);
                } else if (t.type === "DOT_DEGREE") {
                    add("5.5");
                } else if (t.type === "SEC_DOM") {
                    const tg = String(t.target || "");
                    if (HE.isOneB && HE.isOneB(t)) add("1b");
                    else if (tg.includes(".")) add("5.5");
                    else { const m = tg.match(/^[b#]?([1-7])/); if (m) add(m[1]); }
                } else if (t.type === "MOD") {
                    const v = String(t.value || "").trim();
                    if (v === "m" || v === "M") {
                        const mk = `!${v}!`;
                        if (seq[seq.length - 1] !== mk) seq.push(mk);
                        all.push(mk);
                        seen = new Set();
                    }
                } else if (t.type === "SECTION") {
                    try { walk(HE.tokenize(t.content)); } catch (e) {}
                }
            }
        };
        if (str.trim() && HE && HE.tokenize) {
            try { walk(HE.tokenize(str)); } catch (e) {}
        }
        const feat = new Set([...set].map(d => "u" + d));
        for (let i = 1; i < all.length; i++) if (all[i] !== all[i - 1]) feat.add("b" + all[i - 1] + ">" + all[i]);
        seq.filter(x => x.startsWith("!")).forEach(x => feat.add("m" + x));
        const info = { str, set, seq, feat };
        _st.degCache.set(song.id, info);
        return info;
    }
    const _songDegrees = s => _songInfo(s).set;

    const modChip = mk => `<span title="${mk === "!m!" ? "Modula para menor" : "Modula para maior"}"
        style="display:inline-flex;align-items:center;height:18px;padding:0 4px;border-radius:5px;
        background:#8b5cf628;border:1px solid #8b5cf6;color:#a78bfa;font-weight:700;font-size:.62rem;">${mk}</span>`;


    const ball = (d, on = true, extraCls = "", size = 26) => {
        const c = DEG_COLORS[d];
        const w = (d === "5.5" || d === "1b" || d === "b3o") ? size + Math.round(size * .45) : size;
        return `<span class="ha-ball ${extraCls}" data-deg="${d}" title="Grau ${d}"
            style="display:inline-flex;align-items:center;justify-content:center;
            min-width:${w}px;height:${size}px;padding:0 ${size > 18 ? 4 : 2}px;border-radius:99px;
            background:${on ? c : "transparent"};color:${on ? (d === "b3o" ? "#14532d" : "#fff") : (d === "b3o" ? "#4ade80" : c)};
            border:2px solid ${c};font-weight:700;font-size:${size > 22 ? ".8rem" : size > 18 ? ".7rem" : ".62rem"};
            cursor:${extraCls ? "pointer" : "default"};opacity:${on ? 1 : .45};
            box-sizing:border-box;">${d}</span>`;
    };

    function _applyFilters(songs) {
        const f = _st.filters;
        let r = songs;
        if (f.setlistIds.size > 0)
            r = r.filter(s => {
                const sl = _st.memberMap[s.id];
                return sl && [...f.setlistIds].some(id => sl.has(id));
            });
        if (f.keys.size > 0)   r = r.filter(s => f.keys.has(s.original_key));
        if (f.keyMode)         r = r.filter(s => !!s.original_key && /m$/.test(s.original_key) === (f.keyMode === "m"));
        if (f.flags.size > 0)  r = r.filter(s => f.flags.has(s.status_flag ?? 0));
        if (f.harm !== null)   r = r.filter(s => !!(s.harmony_str && s.harmony_str.trim()) === f.harm);
        if (f.letra !== null)  r = r.filter(s => !!s.has_lyrics === f.letra);
        if (f.link !== null)   r = r.filter(s => !!s.audio_url === f.link);
        if (f.degrees.size > 0)
            r = r.filter(s => {
                const ds = _songDegrees(s);
                return [...f.degrees].every(d => ds.has(d));
            });
        return r;
    }

    async function _fetchSetlistMembership(slId) {
        if (_st.fetchedSlIds.has(slId)) return;
        _st.fetchedSlIds.add(slId);
        try {
            const songs = await window.HMSAPI.Songs.getAll({ setlistId: slId });
            (songs || []).forEach(s => {
                if (!_st.memberMap[s.id]) _st.memberMap[s.id] = new Set();
                _st.memberMap[s.id].add(slId);
            });
        } catch (e) { _st.fetchedSlIds.delete(slId); }
    }

    // ── Ordenação ─────────────────────────────────────────────────────────
    const _keyIdx = v => {
        const i = window.HarmonyEngine.allKeys().findIndex(k => k.value === v);
        return i < 0 ? 999 : i;
    };
    const _byTitle = (a, b) => String(a.title || "").localeCompare(String(b.title || ""), "pt-BR");
    function _jaccard(A, B) {
        if (!A.size && !B.size) return 0;
        let inter = 0; for (const x of A) if (B.has(x)) inter++;
        return inter / (A.size + B.size - inter);
    }
    // Ordem lexicográfica pela sequência de graus a partir do começo da música:
    // 1 6 4 3 2 … < 1 6 4 3 5.5 … ; modulação (!m!/!M!) vem depois dos graus.
    const _RANK = { "1":1, "2":2, "b3o":2.5, "3":3, "4":4, "5":5, "5.5":5.5, "6":6, "7":7, "1b":7.5, "!M!":8, "!m!":9 };
    function _sortBySimilarity(list) {
        const withH = list.filter(s => _songInfo(s).seq.length);
        const noH   = list.filter(s => !_songInfo(s).seq.length).sort(_byTitle);
        // Graus selecionados no filtro: quem os apresenta mais cedo vem antes
        const sel = [..._st.filters.degrees];
        const posKey = s => {
            const q = _songInfo(s).seq;
            const p = sel.map(d => { const i = q.indexOf(d); return i < 0 ? 999 : i; });
            return [Math.max(...p), p.reduce((x, y) => x + y, 0)];
        };
        withH.sort((a, b) => {
            if (sel.length) {
                const pa = posKey(a), pb = posKey(b);
                if (pa[0] !== pb[0]) return pa[0] - pb[0];
                if (pa[1] !== pb[1]) return pa[1] - pb[1];
            }
            const A = _songInfo(a).seq, B = _songInfo(b).seq;
            const n = Math.min(A.length, B.length);
            for (let k = 0; k < n; k++) {
                const d = (_RANK[A[k]] ?? 99) - (_RANK[B[k]] ?? 99);
                if (d) return d;
            }
            return (A.length - B.length) || _byTitle(a, b);
        });
        return withH.concat(noH);
    }
    function _sortList(list, mode) {
        if (mode === "sim") return _sortBySimilarity(list);
        return list.slice().sort((a, b) => (_keyIdx(a.original_key) - _keyIdx(b.original_key)) || _byTitle(a, b));
    }

    // ── Exportação PDF ────────────────────────────────────────────────────
    // Grupo = primeiro grau (≠1) que aparece na música antes de qualquer modulação.
    const MAJ_GROUPS = ["6", "3", "4", "2"];
    const MIN_GROUPS = ["3", "6"];
    const _isMinorKey = v => /m$/.test(v || "");
    function _firstMove(s) {
        for (const x of _songInfo(s).seq) {
            if (x.startsWith("!")) return null;   // modulou antes — desconsidera
            if (x !== "1") return x;
        }
        return null;
    }
    function _exportGroups(list) {
        const groups = [];
        const build = (songs, order, title) => {
            const buckets = new Map(order.map(d => [d, []]));
            const rest = [], noH = [];
            songs.forEach(s => {
                if (!_songInfo(s).seq.length) { noH.push(s); return; }
                const fm = _firstMove(s);
                (buckets.has(fm) ? buckets.get(fm) : rest).push(s);
            });
            order.forEach(d => { const arr = buckets.get(d); if (arr.length)
                groups.push({ title: `${title} — vai ao ${d}º grau no início`, songs: _sortBySimilarity(arr) }); });
            if (rest.length) groups.push({ title: `${title} — outros inícios`, songs: _sortBySimilarity(rest) });
            if (noH.length)  groups.push({ title: `${title} — sem harmonia cadastrada`, songs: noH.sort(_byTitle) });
        };
        build(list.filter(s => !_isMinorKey(s.original_key)), MAJ_GROUPS, "Tons maiores");
        build(list.filter(s =>  _isMinorKey(s.original_key)), MIN_GROUPS, "Tons menores");
        return groups;
    }
    const _loadScript = src => new Promise((res, rej) => {
        if (document.querySelector(`script[src="${src}"]`)) return res();
        const el = document.createElement("script");
        el.src = src; el.onload = res; el.onerror = () => rej(new Error("Falha ao carregar " + src));
        document.head.appendChild(el);
    });
    async function _ensurePdfLibs() {
        if (!(window.jspdf && window.jspdf.jsPDF))
            await _loadScript("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
        if (!window.jspdf.jsPDF.API.autoTable)
            await _loadScript("https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js");
    }
    const _hex = h => [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16)];
    const keyLabel = v => {
        const k = window.HarmonyEngine.allKeys().find(k => k.value === v);
        if (!v) return "—"; return /m$/.test(v) ? v.slice(0, -1) + "-" : v + "+";
    };

    const C = {
        render: async function () {
            const content = document.getElementById("main-content");
            content.innerHTML = `
                <div class="page-header">
                    <div class="page-title">
                        <div class="page-title-icon"><i class="fa-solid fa-magnifying-glass-chart"></i></div>
                        <div>
                            <h2>Análise Harmônica</h2>
                            <p>Filtre o repertório por graus e veja a harmonia funcional de cada música</p>
                        </div>
                    </div>
                </div>
                <div id="ha-filters">
                    <div style="text-align:center;padding:3rem;color:var(--text-muted);">
                        <i class="fa-solid fa-spinner fa-spin" style="font-size:1.5rem;"></i>
                        <div style="margin-top:.75rem;">Carregando playlists e músicas…</div>
                    </div>
                </div>
                <div id="ha-results"></div>`;

            try {
                const [setlists, songs] = await Promise.all([
                    window.HMSAPI.Setlists.getAll(),
                    window.HMSAPI.Songs.getAll(),
                ]);
                _st.setlists = setlists || [];
                _st.allSongs = (songs || []).slice()
                    .sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "pt-BR"));
                if (window.HMSOffline && window.HMSOffline.isOffline()) {
                    try {
                        const links = await window.HMSOfflineDB.setlistSongs.getAll();
                        links.forEach(l => {
                            if (!_st.memberMap[l.song_id]) _st.memberMap[l.song_id] = new Set();
                            _st.memberMap[l.song_id].add(l.setlist_id);
                            _st.fetchedSlIds.add(l.setlist_id);
                        });
                    } catch (e) { console.warn("[HarmonicAnalysis] offline memberMap:", e); }
                }
            } catch (err) {
                _st.setlists = []; _st.allSongs = [];
                window.HMSApp.showToast("Erro ao carregar dados.", "error");
            }
            C._renderFilters();
        },

        _renderFilters() {
            const wrap = document.getElementById("ha-filters");
            if (!wrap) return;
            const f = _st.filters;

            const setlistChips = _st.setlists.length
                ? _st.setlists.map(sl => {
                    const on = f.setlistIds.has(sl.id);
                    const loading = on && !_st.fetchedSlIds.has(sl.id);
                    return `<button class="filter-pill ha-setlist${on ? " active" : ""}"
                        data-id="${esc(sl.id)}" style="height:28px;border-radius:99px;">
                        ${loading ? '<i class="fa-solid fa-spinner fa-spin" style="font-size:.65rem;"></i> ' : ""}${esc(sl.name)}</button>`;
                }).join("")
                : `<span style="font-size:.78rem;color:var(--text-muted);">Nenhuma playlist encontrada</span>`;

            const keyChips = `
                <button class="filter-pill ha-kmode${f.keyMode === "M" ? " active" : ""}" data-mode="M" style="font-weight:700;">Maiores</button>
                <button class="filter-pill ha-kmode${f.keyMode === "m" ? " active" : ""}" data-mode="m" style="font-weight:700;margin-right:8px;">Menores</button>` +
                window.HarmonyEngine.allKeys().map(k =>
                `<button class="filter-pill ha-key${f.keys.has(k.value) ? " active" : ""}" data-key="${esc(k.value)}">${esc(k.label)}</button>`
            ).join("");

            const flagBtn = n => `<button class="filter-pill sf-${n} ha-flag${f.flags.has(n) ? " active" : ""}" data-flag="${n}" title="${FLAG_LBL[n]}"><i class="fa-solid fa-flag"></i></button>`;
            const flagChips = `
                <button class="filter-pill ha-flag-all${f.flags.size === 0 ? " active" : ""}" title="Todas">·</button>
                ${[1,2,3,4,5].map(flagBtn).join("")}
                <button class="filter-pill ha-flag${f.flags.has(0) ? " active" : ""}" data-flag="0" title="${FLAG_LBL[0]}"><i class="fa-solid fa-flag" style="opacity:.25;"></i></button>`;

            const degChips = `
                <button class="filter-pill ha-deg-all${f.degrees.size === 0 ? " active" : ""}" title="Todos">·</button>
                ${DEG_ORDER.map(d => ball(d, f.degrees.has(d), "ha-deg", 28)).join("")}`;

            const tri = (cls, cur, val, label) =>
                `<button class="filter-pill ${cls}${cur === val ? " active" : ""}" data-val="${val}">${label}</button>`;

            wrap.innerHTML = `
            <div class="panel" style="margin-bottom:.75rem;padding:14px 16px;">
                <div style="margin-bottom:14px;">
                    <div class="filter-group-label">PLAYLISTS <span class="filter-group-hint">vazio = todas</span></div>
                    <div class="filter-row">${setlistChips}</div>
                </div>
                <div style="margin-bottom:14px;">
                    <div class="filter-group-label">TOM <span class="filter-group-hint">vazio = todos</span></div>
                    <div class="filter-row">${keyChips}</div>
                </div>
                <div style="margin-bottom:14px;">
                    <div class="filter-group-label">FLAG <span class="filter-group-hint">vazio = todas</span></div>
                    <div class="filter-row" style="align-items:center;">${flagChips}</div>
                </div>
                <div style="margin-bottom:14px;">
                    <div class="filter-group-label">GRAUS <span class="filter-group-hint">vazio = todos · música deve conter todos os selecionados</span></div>
                    <div class="filter-row" style="align-items:center;gap:6px;">${degChips}</div>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:14px;align-items:center;">
                    <div style="display:flex;align-items:center;gap:4px;margin-right:10px;">
                        <span class="filter-label">Ordenar:</span>
                        <button class="filter-pill ha-sort${f.sort === "sim" ? " active" : ""}" data-sort="sim"><i class="fa-solid fa-diagram-project"></i> Similaridade harmônica</button>
                        <button class="filter-pill ha-sort${f.sort === "key" ? " active" : ""}" data-sort="key"><i class="fa-solid fa-key"></i> Tom</button>
                    </div>
                    <button id="ha-export" class="btn btn-primary" style="margin-left:auto;height:30px;padding:0 12px;font-size:.8rem;">
                        <i class="fa-solid fa-file-pdf"></i> Exportar harmonias
                    </button>
                    ${["harm:Harm","letra:Letra","link:Link"].map(p => {
                        const [k, lbl] = p.split(":");
                        return `<div style="display:flex;align-items:center;gap:4px;">
                            <span class="filter-label">${lbl}:</span>
                            ${tri("ha-" + k, f[k], null, "·")}${tri("ha-" + k, f[k], true, "S")}${tri("ha-" + k, f[k], false, "N")}
                        </div>`;
                    }).join("")}
                </div>
            </div>`;

            C._bindFilterEvents();
            C._renderResults();
        },

        _renderResults() {
            const box = document.getElementById("ha-results");
            if (!box) return;
            const pending = [..._st.filters.setlistIds].some(id => !_st.fetchedSlIds.has(id));
            if (pending) {
                box.innerHTML = `<div style="padding:1.5rem;text-align:center;color:var(--text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> Calculando…</div>`;
                return;
            }
            const list = _sortList(_applyFilters(_st.allSongs), _st.filters.sort);
            C._list = list;
            const HE = window.HarmonyEngine;
            const rows = list.map((s, i) => {
                const balls = _songInfo(s).seq.map(d => d.startsWith("!") ? modChip(d) : ball(d, true, "", 18)).join("");
                return `<tr class="ha-row" data-idx="${i}" style="cursor:pointer;border-bottom:1px solid var(--glass-border);">
                    <td style="padding:6px 8px;vertical-align:top;">
                        <div style="font-weight:600;font-size:.82rem;line-height:1.25;color:var(--text-primary);">${esc(s.title)}</div>
                        ${s.artist ? `<div style="font-size:.72rem;color:var(--text-muted);">${esc(s.artist)}</div>` : ""}
                    </td>
                    <td style="padding:6px 6px;vertical-align:top;white-space:nowrap;font-family:var(--font-mono);font-size:.8rem;font-weight:600;">${esc(keyLabel(s.original_key))}</td>
                    <td style="padding:8px 10px;vertical-align:top;">
                        <div style="display:flex;flex-wrap:wrap;gap:3px;">${balls || '<span style="color:var(--text-muted);font-size:.75rem;">—</span>'}</div>
                    </td>
                    <td style="padding:8px 10px;vertical-align:top;">
                        <div style="font-size:.85rem;color:var(--text-primary);white-space:pre-wrap;word-break:break-word;line-height:1.5;">${s.harmony_str && s.harmony_str.trim() ? esc(s.harmony_str.trim()) : '<span style="color:var(--text-muted);">—</span>'}</div>
                    </td>
                </tr>`;
            }).join("");

            box.innerHTML = `
            <div class="panel" style="padding:10px 12px;">
                <div style="font-size:.82rem;color:var(--text-muted);margin-bottom:8px;">
                    <i class="fa-solid fa-music"></i> <strong style="color:var(--text-primary);">${list.length}</strong> música${list.length !== 1 ? "s" : ""}
                </div>
                ${list.length ? `
                <div style="overflow-x:auto;">
                <table style="width:100%;border-collapse:collapse;">
                    <thead><tr style="text-align:left;font-size:.7rem;letter-spacing:.06em;color:var(--text-muted);border-bottom:1px solid var(--glass-border);">
                        <th style="padding:6px 8px;width:15%;">MÚSICA</th>
                        <th style="padding:6px 6px;width:44px;">TOM</th>
                        <th style="padding:6px 6px;width:22%;">GRAUS</th>
                        <th style="padding:6px 10px;">HARMONIA FUNCIONAL</th>
                    </tr></thead>
                    <tbody>${rows}</tbody>
                </table></div>`
                : `<div style="padding:1.5rem;text-align:center;color:var(--text-muted);">Nenhuma música encontrada com esses filtros.</div>`}
            </div>`;

            box.querySelectorAll(".ha-row").forEach(tr =>
                tr.addEventListener("click", () => {
                    const s = C._list[+tr.dataset.idx];
                    if (s && window.RepertoireComponent?._openShowDetail) window.RepertoireComponent._openShowDetail(s);
                })
            );
        },

        _exportPdf: async function () {
            const btn = document.getElementById("ha-export");
            const list = _applyFilters(_st.allSongs);
            if (!list.length) { window.HMSApp.showToast("Nenhuma música no filtro.", "warning"); return; }
            if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Gerando…'; }
            try {
                await _ensurePdfLibs();
                const { jsPDF } = window.jspdf;
                const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
                doc.setFontSize(14); doc.text("Análise Harmônica", 10, 12);
                doc.setFontSize(8); doc.setTextColor(120);
                doc.text(`${list.length} músicas · ${new Date().toLocaleDateString("pt-BR")}`, 10, 17);
                doc.setTextColor(0);

                const body = [];
                _exportGroups(list).forEach(g => {
                    body.push([{ content: `${g.title} (${g.songs.length})`, colSpan: 4,
                        styles: { fillColor: [55, 48, 107], textColor: 255, fontStyle: "bold", fontSize: 9 } }]);
                    g.songs.forEach(s => body.push([
                        s.title + (s.artist ? `\n${s.artist}` : ""),
                        keyLabel(s.original_key),
                        { content: _songInfo(s).seq.join("  "), _seq: _songInfo(s).seq },
                        (s.harmony_str || "").trim() || "—",
                    ]));
                });

                doc.autoTable({
                    startY: 21,
                    head: [["Música", "Tom", "Graus", "Harmonia funcional"]],
                    body,
                    theme: "grid",
                    rowPageBreak: "avoid",   // não divide uma música entre páginas
                    styles: { fontSize: 7.5, cellPadding: 1.5, valign: "top", overflow: "linebreak" },
                    headStyles: { fillColor: [30, 30, 40], textColor: 255 },
                    columnStyles: { 0: { cellWidth: 42 }, 1: { cellWidth: 11, halign: "center", fontStyle: "bold" },
                                    2: { cellWidth: 62 }, 3: { cellWidth: "auto" } },
                    margin: { left: 8, right: 8 },
                    // Desenha as bolas coloridas dos graus
                    didParseCell: d => { if (d.section === "body" && d.column.index === 2 && d.cell.raw && d.cell.raw._seq) { d.cell.text = [""]; d.cell.styles.minCellHeight = Math.ceil(d.cell.raw._seq.length / 11) * 4.8 + 2; } },
                    didDrawCell: d => {
                        if (d.section !== "body" || d.column.index !== 2 || !d.cell.raw || !d.cell.raw._seq) return;
                        const r = 1.9; let x = d.cell.x + 1.5; let y = d.cell.y + 1.5 + r;
                        const maxX = d.cell.x + d.cell.width - 1.5;
                        d.cell.raw._seq.forEach(t => {
                            const isMod = t.startsWith("!");
                            const w = isMod ? 6 : ((t === "5.5" || t === "1b" || t === "b3o") ? 5.6 : r * 2);
                            if (x + w > maxX) { x = d.cell.x + 1.5; y += r * 2 + 1; }
                            const col = isMod ? [139, 92, 246] : _hex(DEG_COLORS[t] || "#888888");
                            doc.setFillColor(...col);
                            doc.roundedRect(x, y - r, w, r * 2, r, r, "F");
                            if (t === "b3o") doc.setTextColor(20, 83, 45); else doc.setTextColor(255); doc.setFontSize(5.5); doc.setFont(undefined, "bold");
                            doc.text(t, x + w / 2, y + 0.7, { align: "center" });
                            x += w + 0.8;
                        });
                        doc.setTextColor(0); doc.setFont(undefined, "normal");
                    },
                    didDrawPage: () => {
                        doc.setFontSize(7); doc.setTextColor(150);
                        doc.text(`Página ${doc.internal.getNumberOfPages()}`, doc.internal.pageSize.getWidth() - 20, doc.internal.pageSize.getHeight() - 5);
                        doc.setTextColor(0);
                    },
                });
                doc.save(`harmonias_${new Date().toISOString().slice(0,10)}.pdf`);
            } catch (e) {
                console.error("[HarmonicAnalysis] export:", e);
                window.HMSApp.showToast("Erro ao gerar PDF (precisa de internet para carregar o gerador).", "error");
            } finally {
                if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-file-pdf"></i> Exportar harmonias'; }
            }
        },
        _bindFilterEvents() {
            const wrap = document.getElementById("ha-filters");
            if (!wrap) return;
            const f = _st.filters;
            const toggle = (set, v) => set.has(v) ? set.delete(v) : set.add(v);

            wrap.querySelectorAll(".ha-setlist").forEach(btn =>
                btn.addEventListener("click", async () => {
                    const id = btn.dataset.id;
                    if (f.setlistIds.has(id)) { f.setlistIds.delete(id); C._renderFilters(); }
                    else { f.setlistIds.add(id); C._renderFilters(); await _fetchSetlistMembership(id); C._renderFilters(); }
                }));
            wrap.querySelectorAll(".ha-key").forEach(btn =>
                btn.addEventListener("click", () => { toggle(f.keys, btn.dataset.key); C._renderFilters(); }));
            document.getElementById("ha-export")?.addEventListener("click", () => C._exportPdf());
            wrap.querySelectorAll(".ha-sort").forEach(btn =>
                btn.addEventListener("click", () => { f.sort = btn.dataset.sort; C._renderFilters(); }));
            wrap.querySelectorAll(".ha-kmode").forEach(btn =>
                btn.addEventListener("click", () => {
                    f.keyMode = f.keyMode === btn.dataset.mode ? null : btn.dataset.mode;
                    C._renderFilters();
                }));
            wrap.querySelector(".ha-flag-all")?.addEventListener("click", () => { f.flags.clear(); C._renderFilters(); });
            wrap.querySelectorAll(".ha-flag").forEach(btn =>
                btn.addEventListener("click", () => { toggle(f.flags, +btn.dataset.flag); C._renderFilters(); }));
            wrap.querySelector(".ha-deg-all")?.addEventListener("click", () => { f.degrees.clear(); C._renderFilters(); });
            wrap.querySelectorAll(".ha-deg").forEach(b =>
                b.addEventListener("click", () => { toggle(f.degrees, b.dataset.deg); C._renderFilters(); }));
            ["harm","letra","link"].forEach(k =>
                wrap.querySelectorAll(".ha-" + k).forEach(btn =>
                    btn.addEventListener("click", () => {
                        const v = btn.dataset.val;
                        f[k] = v === "null" ? null : v === "true";
                        C._renderFilters();
                    })));
        },
    };

    window.HarmonicAnalysisComponent = C;
    console.info("[HMS] HarmonicAnalysisComponent v1 loaded.");
})();
