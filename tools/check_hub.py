"""Check the hub's invariants, so a mistake while adding a board is caught before it ships.

The home page couples several things that must agree (see the README's "Adding a new device"):
each board is a <li class="device"> with an id, a data-photo and <img> pointing at a real
cut-out in assets/devices/, a link to a board folder that exists, a spec line, a description,
and a firmware-source link; and every board folder should be in sitemap.xml. This verifies all
of that from index.html, the filesystem and sitemap.xml. Stdlib only — no install needed.

  python tools/check_hub.py          # prints problems; exit 1 if any, 0 if clean
"""
import html.parser
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]


class Devices(html.parser.HTMLParser):
    """Collect each <li class="device"> and the fields inside it. Devices never nest a
    <li>, so open on the device's <li> and close on the next </li> — no depth counting,
    which void tags like <img> would throw off."""
    def __init__(self):
        super().__init__()
        self.items = []
        self._cur = None
        self._grab = None        # which text field we are capturing

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        cls = a.get('class', '').split()
        if tag == 'li' and 'device' in cls:
            self._cur = {'id': a.get('id'), 'photo': a.get('data-photo'), 'fig': a.get('data-fig'),
                         'img': None, 'href': None, 'source': None, 'name': '', 'spec': '', 'desc': ''}
            return
        if self._cur is None:
            return
        if tag == 'img' and self._cur['img'] is None:
            self._cur['img'] = a.get('src')
        if tag == 'a' and 'device-link' in cls:
            self._cur['href'] = a.get('href')
        if tag == 'a' and 'device-source' in cls:
            self._cur['source'] = a.get('href')
        if 'device-name' in cls:
            self._grab = 'name'
        elif 'device-spec' in cls:
            self._grab = 'spec'
        elif 'device-desc' in cls:
            self._grab = 'desc'

    def handle_data(self, data):
        if self._cur is not None and self._grab:
            self._cur[self._grab] += data

    def handle_entityref(self, name):
        if self._cur is not None and self._grab:
            self._cur[self._grab] += ' '   # &middot; etc. — just a separator for our purposes

    def handle_endtag(self, tag):
        if self._cur is None:
            return
        if self._grab and tag in ('h2', 'p'):
            self._grab = None
        if tag == 'li':
            for k in ('name', 'spec', 'desc'):
                self._cur[k] = ' '.join(self._cur[k].split())
            self.items.append(self._cur)
            self._cur = None


def main():
    problems = []
    index = (ROOT / 'index.html').read_text(encoding='utf-8')
    p = Devices()
    p.feed(index)
    items = p.items

    if not items:
        print('no <li class="device"> found in index.html')
        return 1

    sitemap = (ROOT / 'sitemap.xml').read_text(encoding='utf-8') if (ROOT / 'sitemap.xml').exists() else ''

    seen_ids = set()
    for i, d in enumerate(items, 1):
        where = f'board #{i} ({d["id"] or d["href"] or "?"})'

        if not d['id']:
            problems.append(f'{where}: no id (needed for #hash deep-links)')
        elif d['id'] in seen_ids:
            problems.append(f'{where}: duplicate id "{d["id"]}"')
        seen_ids.add(d['id'])

        # href -> folder slug; id should equal it
        slug = None
        if not d['href']:
            problems.append(f'{where}: no device-link href')
        else:
            m = re.fullmatch(r'\./([A-Za-z0-9-]+)/', d['href'])
            if not m:
                problems.append(f'{where}: href "{d["href"]}" is not ./<folder>/')
            else:
                slug = m.group(1)
                if d['id'] and d['id'] != slug:
                    problems.append(f'{where}: id "{d["id"]}" != folder "{slug}"')
                folder = ROOT / slug
                if not (folder / 'index.html').exists():
                    problems.append(f'{where}: {slug}/index.html is missing')
                if sitemap and f'/flashers/{slug}/' not in sitemap:
                    problems.append(f'{where}: {slug}/ not listed in sitemap.xml')

        for field, label in (('photo', 'data-photo'), ('img', '<img> src')):
            ref = d[field]
            if not ref:
                problems.append(f'{where}: no {label}')
            elif not (ROOT / ref.lstrip('./')).exists():
                problems.append(f'{where}: {label} "{ref}" does not exist')
        if d['photo'] and d['img'] and d['photo'] != d['img']:
            problems.append(f'{where}: data-photo and <img> src differ ({d["photo"]} vs {d["img"]})')

        if not d['fig']:
            problems.append(f'{where}: no data-fig (stage caption)')
        if not d['source']:
            problems.append(f'{where}: no firmware-source link')
        for field in ('name', 'spec', 'desc'):
            if not d[field]:
                problems.append(f'{where}: empty {field}')

    if sitemap and f'/flashers/</loc>' not in sitemap and 'qwavey.github.io/flashers/<' not in sitemap:
        # hub itself should be in the sitemap
        if not re.search(r'flashers/</loc>|flashers/"', sitemap) and 'flashers/</loc>' not in sitemap:
            if '<loc>https://qwavey.github.io/flashers/</loc>' not in sitemap:
                problems.append('sitemap.xml: the hub URL (…/flashers/) is not listed')

    print(f'checked {len(items)} boards')
    if problems:
        print(f'\n{len(problems)} problem(s):')
        for p_ in problems:
            print('  - ' + p_)
        return 1
    print('all hub invariants hold')
    return 0


if __name__ == '__main__':
    sys.exit(main())
