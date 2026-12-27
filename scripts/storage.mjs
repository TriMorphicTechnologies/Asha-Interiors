// Adapt the Worker storage bindings to a single Node instance.
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';

export function storage(directory) {
  mkdirSync(join(directory,'media'), { recursive:true, mode:0o700 });
  const db = new DatabaseSync(join(directory,'studio.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
  db.exec('CREATE TABLE IF NOT EXISTS app_migrations(name TEXT PRIMARY KEY)');
  for (const file of readdirSync('drizzle').filter(n=>n.endsWith('.sql')).sort()) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (!db.prepare('SELECT 1 FROM app_migrations WHERE name=?').get(file)) {
        db.exec(readFileSync(join('drizzle',file),'utf8'));
        db.prepare('INSERT INTO app_migrations(name) VALUES (?)').run(file);
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
  const DB = {
    prepare(query) {
      const stmt=db.prepare(query);
      const bind=(...args)=>({
        first: async()=>stmt.get(...args) || null,
        all: async()=>({results:stmt.all(...args)}),
        run: async()=>({success:true,meta:stmt.run(...args)})
      });
      return {bind,...bind()};
    }
  };
  function path(key) {
    if (!/^media\/[a-f0-9-]{36}\.(webp|jpg|png)$/.test(key)) throw new Error('Invalid photo path');
    return join(directory,key);
  }
  const BUCKET = {
    put: (key,data)=>writeFile(path(key),data,{flag:'wx',mode:0o600}),
    async get(key) {
      try {
        const body=await readFile(path(key));
        const ext=key.split('.').pop();
        return {body,httpMetadata:{contentType:'image/'+(ext==='jpg'?'jpeg':ext)}};
      } catch (e) {if(e.code==='ENOENT')return null;throw e}
    },
    delete: key=>unlink(path(key)).catch(e=>{if(e.code!=='ENOENT')throw e})
  };
  return {DB,BUCKET,close:()=>db.close()};
}
