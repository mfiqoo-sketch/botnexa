/* BotNexa free, on-device Urdu speech synthesis.
 * Uses Piper's open browser phonemizer/ONNX runtime assets and the MIT-licensed
 * ur_PK Aegis female voice model. Model/runtime are downloaded lazily and
 * generated speech stays on the user's device.
 */
(function () {
  "use strict";

  const ORT_BASE = "https://cdn.jsdelivr.net/gh/piper-tts/piper-tts.github.io@main/vendor/ort/";
  const PH_BASE = "https://cdn.jsdelivr.net/gh/piper-tts/piper-tts.github.io@main/vendor/phonemize/";
  const MODEL_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main/ur/ur_PK/aegis_female/medium/ur_PK-aegis_female-medium.onnx";
  const CONFIG_URL = "https://huggingface.co/rhasspy/piper-voices/resolve/main/ur/ur_PK/aegis_female/medium/ur_PK-aegis_female-medium.onnx.json";
  const PH = { pad: "_", bos: "^", eos: "$", interspersePad: true, addBos: true, addEos: true };
  let runtimePromise = null;
  let phonemizerPromise = null;
  let enginePromise = null;
  let audioContext = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-botnexa-piper="' + src + '"]');
      if (existing) {
        if (existing.dataset.loaded === "yes") return resolve();
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", reject, { once: true });
        return;
      }
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.dataset.botnexaPiper = src;
      script.onload = () => { script.dataset.loaded = "yes"; resolve(); };
      script.onerror = () => reject(new Error("Piper runtime download failed"));
      document.head.appendChild(script);
    });
  }

  async function ensureRuntime(onStatus) {
    if (!runtimePromise) {
      runtimePromise = (async () => {
        if (onStatus) onStatus("اردو آواز کا مفت انجن لوڈ ہو رہا ہے…");
        await loadScript(ORT_BASE + "ort.wasm.min.js");
        await loadScript(PH_BASE + "piper_phonemize.js");
        if (!window.ort || typeof window.createPiperPhonemize !== "function") {
          throw new Error("Piper browser runtime is unavailable");
        }
        window.ort.env.wasm.wasmPaths = ORT_BASE;
        window.ort.env.wasm.numThreads = 1;
      })().catch(error => { runtimePromise = null; throw error; });
    }
    return runtimePromise;
  }

  async function getPhonemizer() {
    if (!phonemizerPromise) {
      phonemizerPromise = (async () => {
        const output = [];
        const mod = await window.createPiperPhonemize({
          print: line => output.push(JSON.parse(line)),
          printErr: line => console.warn("[BotNexa Urdu voice]", line),
          locateFile: file => PH_BASE + file
        });
        return {
          phonemize(text) {
            output.length = 0;
            const code = mod.callMain([
              "--espeak_data", "/espeak-ng-data",
              "--language", "ur",
              "--input", JSON.stringify([{ text }])
            ]);
            if (code !== 0 || !output.length) throw new Error("Urdu phonemization failed");
            return output[0].phoneme_ids || [];
          }
        };
      })().catch(error => { phonemizerPromise = null; throw error; });
    }
    return phonemizerPromise;
  }

  async function getEngine(onStatus) {
    if (!enginePromise) {
      enginePromise = (async () => {
        await ensureRuntime(onStatus);
        if (onStatus) onStatus("اردو آواز کا ماڈل پہلی بار ڈاؤن لوڈ ہو رہا ہے…");
        const [modelResponse, configResponse] = await Promise.all([
          fetch(MODEL_URL, { cache: "force-cache" }),
          fetch(CONFIG_URL, { cache: "force-cache" })
        ]);
        if (!modelResponse.ok || !configResponse.ok) throw new Error("Urdu voice model download failed");
        const [modelBuffer, config] = await Promise.all([modelResponse.arrayBuffer(), configResponse.json()]);
        if (onStatus) onStatus("اردو آواز تیار کی جا رہی ہے…");
        const session = await window.ort.InferenceSession.create(modelBuffer, { executionProviders: ["wasm"] });
        const inference = config.inference || {};
        const sampleRate = config.audio && config.audio.sample_rate || 22050;
        const idMap = config.phoneme_id_map;
        return {
          sampleRate,
          async speak(text) {
            const phonemizer = await getPhonemizer();
            const ids = phonemizer.phonemize(text);
            if (!ids.length) throw new Error("Urdu voice produced no phonemes");

            // Piper's phonemizer returns sentence-delimited IDs, including EOS.
            // Infer each sentence separately for more reliable long replies.
            const eosId = idMap && idMap["$"] && idMap["$"][0];
            const sentences = [];
            let current = [];
            for (const id of ids) {
              current.push(id);
              if (eosId !== undefined && id === eosId) {
                sentences.push(current);
                current = [];
              }
            }
            if (current.length) sentences.push(current);
            if (!sentences.length) sentences.push(ids);

            const audioParts = [];
            for (const sentence of sentences) {
              const inputIds = sentence.map(BigInt);
              const feeds = {
                input: new window.ort.Tensor("int64", BigInt64Array.from(inputIds), [1, inputIds.length]),
                input_lengths: new window.ort.Tensor("int64", BigInt64Array.from([BigInt(inputIds.length)]), [1]),
                scales: new window.ort.Tensor("float32", Float32Array.from([
                  inference.noise_scale ?? 0.667,
                  inference.length_scale ?? 1,
                  inference.noise_w ?? 0.8
                ]), [3])
              };
              const result = await session.run(feeds);
              audioParts.push(result.output.data);
            }

            if (audioParts.length === 1) return audioParts[0];
            const silence = new Float32Array(Math.round(sampleRate * 0.2));
            const totalLength = audioParts.reduce((sum, part) => sum + part.length, 0)
              + silence.length * (audioParts.length - 1);
            const combined = new Float32Array(totalLength);
            let offset = 0;
            audioParts.forEach((part, index) => {
              combined.set(part, offset);
              offset += part.length;
              if (index < audioParts.length - 1) {
                combined.set(silence, offset);
                offset += silence.length;
              }
            });
            return combined;
          }
        };
      })().catch(error => { enginePromise = null; throw error; });
    }
    return enginePromise;
  }

  function toWav(samples, sampleRate) {
    const buffer = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buffer);
    const write = (offset, value) => {
      for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
    };
    write(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true);
    write(8, "WAVE"); write(12, "fmt "); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    write(36, "data"); view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
    }
    return new Blob([buffer], { type: "audio/wav" });
  }

  function prime() {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioContext) audioContext = new AudioContextClass();
    if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
  }

  function speak(text, onStatus) {
    let cancelled = false;
    let source = null;
    const done = (async () => {
      const engine = await getEngine(onStatus);
      if (cancelled) return;
      if (onStatus) onStatus("ایمی اردو میں جواب دے رہی ہے…");
      const samples = await engine.speak(String(text || ""));
      if (cancelled) return;
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error("Web Audio is not supported");
      if (!audioContext) audioContext = new AudioContextClass();
      if (audioContext.state === "suspended") await audioContext.resume();
      if (cancelled) return;
      const buffer = audioContext.createBuffer(1, samples.length, engine.sampleRate);
      buffer.copyToChannel(samples, 0);
      source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContext.destination);
      await new Promise(resolve => {
        source.onended = resolve;
        source.start(0);
      });
    })().finally(() => {
      if (source) { try { source.disconnect(); } catch (ignore) {} }
    });
    return {
      done,
      cancel() {
        cancelled = true;
        if (source) { try { source.stop(); } catch (ignore) {} }
      }
    };
  }

  window.BotNexaUrduVoice = { prime, speak };
})();
