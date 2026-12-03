# COMPILADOR: junta index.html + css/style.css + js/script.js em um único arquivo,
# "diario-completo.html", que abre com dois cliques, sem depender de pastas.
# Uso: python3 compilar.py
html = open('index.html', encoding='utf-8').read()
css = open('css/style.css', encoding='utf-8').read().rstrip('\n')
js = open('js/script.js', encoding='utf-8').read().rstrip('\n')
# Troca a chamada do CSS pelo próprio conteúdo do CSS
html = html.replace('<link rel="stylesheet" href="css/style.css">', '<style>\n' + css + '\n</style>')
# Troca a chamada do JavaScript pelo próprio conteúdo do JavaScript
html = html.replace('<script src="js/script.js"></script>', '<script>\n' + js + '\n</script>')
open('diario-completo.html', 'w', encoding='utf-8').write(html)
print('Pronto: diario-completo.html criado.')
