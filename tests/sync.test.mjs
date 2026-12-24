import test from "node:test";
import assert from "node:assert/strict";
import * as Y from "yjs";
import * as decoding from "lib0/decoding";
import { VaultEngine } from "../src/sync/engine.ts";

/** One device: an in-memory disk, and an engine with its own queue. */
class Device {
  constructor(name, files = {}) {
    this.name = name;
    this.disk = new Map(Object.entries(files));
    this.data = new Map();
    this.errors = [];
    this.links = new Map();
    this.busy = 0;
    this.queue = Promise.resolve();
    this.engine = new VaultEngine("v", {
      file: async (a) => {
        switch (a.kind) {
          case "read":
            return this.disk.get(a.path);
          case "save":
          case "place":
            this.disk.set(a.path, a.content);
            return;
          default:
            throw Error(a.kind);
        }
      },
      loadState: async (key) => this.data.get(key) ?? null,
      storeState: async (key, value) => void this.data.set(key, value.slice()),
      run: (task) => this.run(task),
      changed: (note) => this.run(() => this.engine.save(note)),
      replaced: () => {},
      moved: () => {},
      filesChanged: () => {},
      progress: () => {},
      synced: () => {},
      send: (to, message) => this.links.get(to)?.(message),
      error: (message) => this.errors.push(message),
    });
  }
  async boot() {
    await this.run(() => this.engine.start());
    await this.run(() =>
      this.engine.refresh([...this.disk.keys()].map((path) => ({ path, folder: false, modified: 0 }))),
    );
  }
  run(task) {
    this.busy++;
    this.queue = this.queue
      .then(task)
      .catch((e) => this.errors.push(String(e)))
      .finally(() => this.busy--);
    return this.queue;
  }
}
/** Wait until every queue and settle timer is idle. */
async function idle(...devices) {
  for (let quiet = 0; quiet < 4; ) {
    await new Promise((r) => setTimeout(r, 25));
    quiet = devices.some((d) => d.busy || d.engine.settleTimer) ? 0 : quiet + 1;
  }
}
function link(a, b) {
  for (const [from, to] of [
    [a, b],
    [b, a],
  ])
    from.links.set(to.name, (message) =>
      setImmediate(() => {
        const d = decoding.createDecoder(message);
        assert.equal(decoding.readVarString(d), "v");
        to.engine.receive(from.name, d);
      }),
    );
  a.run(() => a.engine.connect(b.name));
}

test("paths from another device cannot leave the vault", async () => {
  const a = new Device("a", { "Ok.md": "ok" });
  const b = new Device("b");
  await a.boot();
  await b.boot();
  for (const bad of ["../evil.md", "/etc/x.md", "a//b.md", ".lanote/x.txt", "C:\\x.md", "a\0.md"])
    await a.run(async () => {
      const notes = a.engine.index.getMap("notes");
      const meta = new Y.Map();
      meta.set("path", bad);
      const id = crypto.randomUUID();
      notes.set(id, meta);
      (await a.engine.load(id)).seed("evil", "test");
    });
  link(a, b);
  await idle(a, b);
  assert.deepEqual(Object.fromEntries(b.disk), { "Ok.md": "ok" });
  for (const d of [a, b]) {
    assert.deepEqual(d.errors, []);
    d.engine.close();
  }
});
