// node build.js: puts all parts into one page, index.html
const fs = require('fs'), read = f => fs.readFileSync(__dirname + '/src/' + f, 'utf8').trim();
const js = ['engine.js', 'draw.js', 'computer.js', 'lessons.js', 'radio.js', 'three.js', 'main.js'].map(read).join('\n\n').replace(/<\/script/gi, '<\\/script');
const page = read('page.html').replace('/*css*/', () => read('page.css')).replace('/*js*/', () => js);
fs.writeFileSync(__dirname + '/index.html', page + '\n');
console.log('index.html', (page.length / 1024).toFixed(0) + ' KB');
