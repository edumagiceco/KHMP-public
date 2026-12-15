"""Linux HWP5 conversion through pyhwp; preserve paragraphs and table candidates."""

import xml.etree.ElementTree as ET

NS = {'h': 'http://www.w3.org/1999/xhtml'}
HWP_HTML_VERSION = 'html-paragraphs-tables-v3'


def paragraph_text(element):
    # HWP controls may be nested inside <p>. Do not fold a whole table or child
    # paragraph into its outer paragraph; each nested paragraph is visited separately.
    parts = [element.text or '']
    for child in element:
        if child.tag.rsplit('}', 1)[-1] in {'table', 'p'}:
            parts.append(' ')
        else:
            parts.append(paragraph_text(child))
        parts.append(child.tail or '')
    return ''.join(parts)


def extract_html(markup: str) -> tuple[str, list[dict]]:
    root = ET.fromstring(markup)
    paragraphs = [paragraph_text(p).strip() for p in root.findall('.//h:body//h:p', NS)]
    text = '\n\n'.join(p for p in paragraphs if p)
    tables = []
    for index, table in enumerate(root.findall('.//h:table', NS), 1):
        rows = []
        merged = False
        # Nested tables are separate candidates, never flatten them into the outer cell.
        if table.findall('.//h:table', NS):
            continue
        trs = []
        for child in table:
            tag = child.tag.rsplit('}', 1)[-1]
            if tag == 'tr':
                trs.append(child)
            elif tag in {'thead', 'tbody', 'tfoot'}:
                trs.extend(child.findall('./h:tr', NS))
        for tr in trs:
            cells = tr.findall('./h:td', NS) + tr.findall('./h:th', NS)
            if not cells:
                continue
            rows.append([' '.join(''.join(cell.itertext()).split()) for cell in cells])
            merged = merged or any(
                int(c.attrib.get('rowspan', '1')) > 1 or int(c.attrib.get('colspan', '1')) > 1 for c in cells
            )
        if rows:
            tables.append(
                {
                    'table_index': index,
                    'rows': rows,
                    'structure': 'pyhwp_html_cells',
                    'merged_cells': merged,
                    'verified': False,
                }
            )
    return text, tables


def _cell_text(cell):
    return ' '.join(''.join(cell.itertext()).split())


def _rows(table):
    trs = []
    for child in table:
        tag = child.tag.rsplit('}', 1)[-1]
        if tag == 'tr':
            trs.append(child)
        elif tag in {'thead', 'tbody', 'tfoot'}:
            trs.extend(child.findall('./h:tr', NS))
    return [[c for c in tr if c.tag.rsplit('}', 1)[-1] in {'td', 'th'}] for tr in trs]


def ordered_lines(markup: str) -> list[dict]:
    """Paragraphs and tables in document order, the shape gold structuring reads.

    A one-cell table is a box around paragraphs (title box, 시사점 box): emit its paragraphs as lines.
    Any other innermost table becomes one `table` item with its cell texts; nested tables are visited
    on their own. Images (bitmap tables) are reported as `image` items so a missing table is visible.
    """
    root = ET.fromstring(markup)
    body = root.find('.//h:body', NS)
    items: list[dict] = []

    def paragraph(p):
        text = ' '.join(paragraph_text(p).split())
        if text:
            items.append({'kind': 'line', 'text': text})
        for child in p.iter():
            tag = child.tag.rsplit('}', 1)[-1]
            if tag == 'img':
                items.append({'kind': 'image', 'text': child.attrib.get('src', '')})

    def walk(node):
        for child in node:
            tag = child.tag.rsplit('}', 1)[-1]
            if tag == 'table':
                table(child)
            elif tag == 'p':
                paragraph(child)
                for inner in child.iter():
                    if inner is not child and inner.tag.rsplit('}', 1)[-1] == 'table' and _outermost(child, inner):
                        table(inner)
            else:
                walk(child)

    def _outermost(container, table_node):
        # True when no other table sits between the paragraph and this table.
        parents = {c: p for p in container.iter() for c in p}
        node = parents.get(table_node)
        while node is not None and node is not container:
            if node.tag.rsplit('}', 1)[-1] == 'table':
                return False
            node = parents.get(node)
        return True

    def table(node):
        rows = _rows(node)
        cells = [c for row in rows for c in row]
        nested = node.findall('.//h:table', NS)
        if sum(bool(_cell_text(c)) for c in cells) <= 1 or nested:
            # Box or wrapper: read its paragraphs (and nested tables) in order.
            for cell in cells:
                if cell.findall('.//h:p', NS) or cell.findall('.//h:table', NS):
                    walk(cell)
                elif _cell_text(cell):
                    items.append({'kind': 'line', 'text': _cell_text(cell)})
            return
        items.append({'kind': 'table', 'rows': [[_cell_text(c) for c in row] for row in rows]})

    walk(body if body is not None else root)
    return items
