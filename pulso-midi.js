// Web MIDI adapter for Pulso. No MIDI output or SysEx is requested.
(() => {
  const padNames = [
    ...Array.from({ length: 8 }, (_, i) => "Acorde " + (i + 1)),
    "Preset −",
    "Preset +",
    "HOLD",
    "Bucle",
    "Octava −",
    "Octava +",
    "Play / II",
    "Stop",
  ];
  const controls = [...labels, "Foco", "Tempo"];
  const actions = [
    "prev",
    "next",
    "hold",
    "loop",
    "lower",
    "higher",
    "play",
    "stop",
  ];
  const standard = () => ({
    notes: Array.from({ length: 16 }, (_, i) => 36 + i),
    cc: [3, 9, 12, 13, 14, 15],
  });
  const inputs = new Map();
  let access,
    selected,
    learning,
    opening = false,
    owner;
  const inPanel = () => dialog.open && dialog.classList.contains("midi-panel");
  const source = (port) => "midi:" + port.id + ":";
  const matches = (port) => /mpd[\s_-]*218/i.test(port.name || "");
  function profile(port) {
    const storage =
      "pulso-midi-1-" +
      JSON.stringify([port.manufacturer, port.name || port.id]);
    let data = { enabled: matches(port), ...standard() };
    try {
      const saved = JSON.parse(localStorage.getItem(storage));
      if (
        saved &&
        typeof saved.enabled === "boolean" &&
        ["notes", "cc"].every((key) => {
          const values = saved[key];
          return (
            Array.isArray(values) &&
            values.length === data[key].length &&
            new Set(values).size === values.length &&
            values.every(
              (x) =>
                Number.isInteger(x) && x >= 0 && x < (key === "cc" ? 120 : 128),
            )
          );
        })
      )
        data = saved;
    } catch {}
    return {
      port,
      data,
      save() {
        try {
          localStorage.setItem(storage, JSON.stringify(this.data));
          return true;
        } catch {
          return false;
        }
      },
    };
  }
  function report(message) {
    if (inPanel() && $("midi-status")) $("midi-status").textContent = message;
  }
  function forgetInput(entry) {
    const prefix = source(entry.port);
    for (const id of held.keys())
      if (String(id).startsWith(prefix)) held.delete(id);
    if (owner === entry) {
      held.delete("sustain");
      latched = null;
      if (!held.size) pause();
      owner = null;
    }
    updateNotes();
  }
  function refresh() {
    const available = [...access.inputs.values()].filter(
      (p) => p.state !== "disconnected",
    );
    let changed = false;
    for (const [id, entry] of inputs) {
      if (available.includes(entry.port)) continue;
      entry.port.onmidimessage = null;
      forgetInput(entry);
      inputs.delete(id);
      changed = true;
      if (selected === entry) selected = null;
    }
    for (const port of available) {
      if (inputs.has(port.id)) continue;
      const entry = profile(port);
      inputs.set(port.id, entry);
      changed = true;
      port.onmidimessage = (e) => receive(entry, e.data);
    }
    if (!selected)
      selected =
        [...inputs.values()].find((e) => matches(e.port)) ||
        inputs.values().next().value;
    $("midi").classList.toggle("on", inputs.size > 0);
    $("midi").title = inputs.size
      ? [...inputs.values()].map((e) => e.port.name).join(" · ")
      : "Esperando dispositivo MIDI";
    if (changed && inPanel()) render();
    else if (changed)
      notify(
        inputs.size ? "MIDI conectado · " + inputs.size : "MIDI desconectado",
      );
  }
  function learn(entry, kind, number, value) {
    if (!learning || !inPanel() || entry !== selected) return false;
    const { key, index } = learning;
    if (key !== kind || (key === "notes" && !value)) return true;
    if (kind === "cc" && number >= 120) {
      report("Elige un CC entre 0 y 119.");
      return true;
    }
    const numbers = entry.data[key],
      prior = numbers.indexOf(number);
    // Swapping keeps all 16 actions reachable on a permuted pad bank.
    if (prior >= 0) numbers[prior] = numbers[index];
    numbers[index] = number;
    const saved = entry.save();
    render();
    report(
      (kind === "cc" ? "CC " : "Nota ") +
        number +
        " → " +
        (kind === "cc" ? controls : padNames)[index] +
        (saved ? " · Guardado" : " · Solo esta sesión"),
    );
    return true;
  }
  function turn(index, value) {
    const t = value / 127;
    if (index < 4) {
      state.knobs[index] = Math.round(100 * t);
      paintDials();
      if (index === 3) params();
      else syncSound();
    } else if (index === 4) seek(t);
    else {
      state.bpm = Math.round(40 + 200 * t);
      $("tempo").textContent = state.bpm + " BPM";
      syncSound();
      resetSweep();
    }
  }
  function receive(entry, data) {
    if (data.length !== 3) return;
    const [status, n, v] = data,
      command = status & 240;
    if (![128, 144, 176].includes(command)) return;
    const kind = command === 176 ? "cc" : "notes";
    const id = source(entry.port) + (status & 15) + ":" + n;
    if (command === 128 || (command === 144 && !v)) {
      release(id);
      return;
    }
    if (command === 176 && [120, 123].includes(n)) {
      stop();
      owner = null;
      return;
    }
    if (learn(entry, kind, n, v)) return;
    const index = entry.data.enabled ? entry.data[kind].indexOf(n) : -1;
    if (selected === entry && inPanel()) {
      const name = (kind === "cc" ? controls : padNames)[index];
      report(
        "Canal " +
          ((status & 15) + 1) +
          " · " +
          (kind === "cc" ? "CC " : "Nota ") +
          n +
          " · " +
          v +
          (name ? " · " + name : ""),
      );
      const tile = $("map-" + kind + "-" + index);
      if (tile) {
        tile.classList.add("hit");
        clearTimeout(tile.timer);
        tile.timer = setTimeout(() => tile.classList.remove("hit"), 160);
      }
    }
    if (command === 176) {
      if (index >= 0) turn(index, v);
      return;
    }
    if (index >= 8) {
      if (index === 14) owner = entry;
      $(actions[index - 8]).click();
    } else {
      owner = entry;
      press(id, index < 0 ? { pitch: n } : { pad: index });
    }
  }
  function grid(key, names, order) {
    const area = document.createElement("div");
    area.className = "midi-grid " + key;
    for (const i of order) {
      const tile = document.createElement("button");
      tile.id = "map-" + key + "-" + i;
      const label = document.createElement("small");
      label.textContent =
        (key === "cc" ? "K" : "P") +
        pad(i + 1) +
        " · " +
        (key === "cc" ? "CC " : "N ") +
        selected.data[key][i];
      const text = document.createElement("b");
      text.textContent = names[i];
      tile.append(label, text);
      tile.onclick = () => {
        const cancel = tile.classList.contains("learn");
        for (const t of all(".midi-grid .learn")) t.classList.remove("learn");
        learning = cancel ? null : { key, index: i };
        tile.classList.toggle("learn", !cancel);
        report(
          cancel
            ? "Aprendizaje cancelado"
            : names[i] +
                " · " +
                (key === "cc" ? "Gira el mando" : "Pulsa el pad") +
                " para asignarlo",
        );
      };
      area.append(tile);
    }
    content.append(area);
  }
  function render() {
    learning = null;
    panel("Control MIDI");
    dialog.classList.add("midi-panel");
    if (!selected) {
      item(
        "Esperando un dispositivo MIDI por USB. Conecta el MPD218 y selecciona el banco A de pads y mandos.",
      );
      return;
    }
    const row = document.createElement("div");
    row.className = "midi-select";
    const devices = document.createElement("select");
    devices.setAttribute("aria-label", "Entrada MIDI para configurar");
    for (const entry of inputs.values())
      devices.add(new Option(entry.port.name || "Entrada MIDI", entry.port.id));
    devices.value = selected.port.id;
    devices.onchange = () => {
      selected = inputs.get(devices.value);
      render();
    };
    const mode = document.createElement("select");
    mode.setAttribute("aria-label", "Perfil MIDI");
    mode.add(new Option("Teclado", "keys"));
    mode.add(new Option("Akai MPD218", "mpd"));
    mode.value = selected.data.enabled ? "mpd" : "keys";
    mode.onchange = () => {
      forgetInput(selected);
      selected.data.enabled = mode.value === "mpd";
      const saved = selected.save();
      render();
      if (!saved) report("Perfil activo solo para esta sesión");
    };
    row.append(devices, mode);
    content.append(row);
    const status = item(
      "Toca un pad o gira un mando para comprobar la entrada.",
    );
    status.id = "midi-status";
    if (selected.data.enabled) {
      grid(
        "notes",
        padNames,
        [12, 13, 14, 15, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3],
      );
      grid("cc", controls, [0, 1, 2, 3, 4, 5]);
      item(
        "Banco A · Para reasignar, elige una casilla y usa el control físico. Si ya estaba asignado, se intercambian las funciones.",
      ).className = "midi-help";
      item("Restaurar mapa de Pulso", () => {
        Object.assign(selected.data, standard());
        const saved = selected.save();
        render();
        report(
          saved
            ? "Mapa inicial restaurado"
            : "Mapa restaurado solo para esta sesión",
        );
      });
    } else
      item(
        "Cada nota controla el piano. Selecciona Akai MPD218 para asignar pads y mandos.",
      );
  }
  dialog.addEventListener("close", () => {
    learning = null;
  });
  async function connect() {
    if (opening) return;
    activate();
    if (!navigator.requestMIDIAccess) {
      panel("Control MIDI");
      item(
        "Este navegador no ofrece Web MIDI. Abre Pulso en Chrome o Edge de escritorio y conecta el Akai por USB.",
      );
      item("Copiar enlace", async () => {
        try {
          await navigator.clipboard.writeText(location.href);
          panel("Enlace copiado");
          item(location.href);
        } catch {
          panel("Enlace de Pulso");
          item(location.href);
        }
      });
      return;
    }
    opening = true;
    try {
      if (!access) {
        access = await navigator.requestMIDIAccess({ sysex: false });
        access.onstatechange = (e) => {
          if (e.port.type === "input") refresh();
        };
      }
      refresh();
      render();
    } catch {
      panel("Control MIDI");
      item(
        "No se pudo acceder al dispositivo. Revisa el permiso MIDI de esta página y vuelve a conectar el cable USB.",
      );
      item("Reintentar", connect);
    } finally {
      opening = false;
    }
  }
  $("midi").onclick = connect;
})();
