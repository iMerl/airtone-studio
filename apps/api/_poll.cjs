const { DataSource } = require("typeorm");
(async () => {
  const ds = new DataSource({
    type: "better-sqlite3",
    database: "/tmp/airtone-studio/data/airtone.db",
    entities: [require("./dist/database/entities/all-entities.js").TaskEntity],
    synchronize: false,
    logging: false,
  });
  await ds.initialize();
  const r = ds.getRepository(require("./dist/database/entities/all-entities.js").TaskEntity);
  const rows = await r.createQueryBuilder("t").orderBy("t.id", "DESC").limit(6).getMany();
  console.log(new Date().toISOString().slice(11,19), JSON.stringify(rows.map(t => ({
    id: t.id.slice(0,8), mod: t.module, s: t.status, prog: t.progress, step: t.current_step,
    ec: t.error_code, em: (t.error_message || "").slice(0, 100),
    start: t.started_at && String(t.started_at).slice(11, 19),
    fin: t.finished_at && String(t.finished_at).slice(11, 19),
    outKeys: Object.keys(t.outputs||{}).slice(0,3),
    repKeys: Object.keys(t.reports||{}).slice(0,4),
  })), null, 2));
  await ds.destroy();
})().catch(e=>console.log("ERR",e.message));
