// One cache per configured store. A page can only read it after owner authentication.
// Explicit reads always check the spreadsheet. Simultaneous readers share one request.
export function withSnapshots(store, clock = Date.now) {
  let snapshot;
  let pending;
  const peek = () => snapshot && clock() - snapshot.at < 3_600_000 ? snapshot : null;
  function list() {
    if (pending) return pending;
    const read = store.list().then(rows => {
      // A write completed while this request was in flight. Never publish the old list.
      if (pending !== read) return peek()?.rows ?? list();
      snapshot = { rows, at: clock() };
      return rows;
    }).finally(() => {
      if (pending === read) pending = undefined;
    });
    pending = read;
    return read;
  }

  async function commit(write, removedId) {
    try {
      const result = await write();
      pending = undefined;
      if (result && peek()) {
        const rows = snapshot.rows.filter(row => row.id !== (removedId ?? result.id));
        if (!removedId) rows.push(result);
        // A write verifies one row. Keep the last full synchronization time.
        snapshot = { ...snapshot, rows };
      } else {
        snapshot = undefined;
      }
      return result;
    } catch (error) {
      pending = snapshot = undefined;
      throw error;
    }
  }

  return {
    ...store, list,
    snapshot() {
      const current = peek();
      return current && { rows: current.rows, kind: store.kind, age: clock() - current.at };
    },
    save: (data, source) => commit(() => store.save(data, source)),
    change: (data, source) => commit(() => store.change(data, source, peek()?.rows)),
    remove: ref => commit(() => store.remove(ref, peek()?.rows), ref.id),
  };
}
