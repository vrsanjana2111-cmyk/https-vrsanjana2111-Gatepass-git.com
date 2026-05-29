const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('gatepass.db');
db.all('SELECT id,type,status,facultyId,wardenId FROM passes', [], (err, rows) => {
  if (err) {
    console.error(err);
    process.exit(1);
  }
  console.log(JSON.stringify(rows, null, 2));
  process.exit(0);
});
