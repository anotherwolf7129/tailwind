# Inline src-core.js into index.html (the page ships as one file).
import re
core = open('src-core.js').read()
html = open('index.html').read()
start = html.index('// Core model: geometry')
end = html.index("if (typeof module !== 'undefined')", start)
end = html.index('\n', end) + 1
open('index.html', 'w').write(html[:start] + core.rstrip('\n') + '\n' + html[end:])
print('inlined', len(core), 'bytes')
