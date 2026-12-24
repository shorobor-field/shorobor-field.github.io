# 1d1

plain html, css and js. no build step: edit the files, run `sh stamp.sh`, and push. the stamp is how open apps notice a new version.

- `app.js` the app, `look.js` fonts and colours, `classes.js` how class sentences turn into aspects, `dice.js` the 3d dice, `sound.js` every sound (made in code, no files), `sw.js` notifications
- `config.js` where the backend lives
- `supabase/schema.sql` the whole backend for a fresh project, `supabase/functions/push` sends notifications
