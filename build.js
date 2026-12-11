// Inlines the sources into one self-contained page: docs/index.html
const fs = require('fs');
const path = require('path');
const src = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const strip = (t) => t.replace(/\nif \(typeof module !== 'undefined'\) module\.exports = \w+;\n?/, '\n').trim();
let page = src('page.html');
for (const [ph, f] of [['/*@ENGINE@*/', 'engine.js'], ['/*@DSL@*/', 'dsl.js'], ['/*@VERIFY@*/', 'verify.js'], ['/*@PRESETS@*/', 'presets.js']]) {
  const code = strip(src(f));
  if (code.includes('</script')) throw new Error(f + ' contains </script');
  if (page.split(ph).length !== 2) throw new Error('placeholder ' + ph);
  page = page.replace(ph, () => code);
}
fs.mkdirSync(path.join(__dirname, 'docs'), { recursive: true });
fs.writeFileSync(path.join(__dirname, 'docs', 'index.html'), page);
console.log('docs/index.html', page.length, 'bytes');
