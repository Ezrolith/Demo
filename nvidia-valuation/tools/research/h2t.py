# Convert SEC HTML to readable text, rendering tables row by row with cells joined by ' | '
import sys, re
from bs4 import BeautifulSoup
src, dst = sys.argv[1], sys.argv[2]
soup = BeautifulSoup(open(src, encoding='utf-8', errors='ignore').read(), 'html.parser')
for t in soup.find_all('table'):
    rows = []
    for tr in t.find_all('tr'):
        cells = []
        for td in tr.find_all(['td', 'th']):
            x = td.get_text(' ', strip=True)
            x = re.sub(r'\s+', ' ', x)
            if x and x not in ('$', ')', '%'):
                cells.append(x)
            elif x in (')', '%') and cells:
                cells[-1] += x
        if cells:
            rows.append(' | '.join(cells))
    t.replace_with(soup.new_string('\n[T]\n' + '\n'.join(rows) + '\n[/T]\n'))
for br in soup.find_all(['br']):
    br.replace_with('\n')
for blk in soup.find_all(['p', 'div', 'li', 'h1', 'h2', 'h3', 'h4']):
    blk.insert_after('\n')
txt = soup.get_text()
txt = re.sub(r'[ \t\xa0]+', ' ', txt)
txt = re.sub(r'\n\s*\n+', '\n', txt)
open(dst, 'w').write(txt)
print(dst, len(txt))
