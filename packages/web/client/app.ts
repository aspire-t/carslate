import { filterCars, type CarFilter, type CarIndexItem } from '../../data/src/query';
import { FIELD_MAP } from '../../data/src/fields';
import { formatValue } from '../../data/src/compare';

function el<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function label(key: string, value: string | number | boolean | null | undefined): string {
  const field = FIELD_MAP.get(key);
  if (!field) return value === null || value === undefined ? '—' : String(value);
  return formatValue(field, value as never);
}

function cell(text: string, className?: string): HTMLTableCellElement {
  const td = document.createElement('td');
  td.textContent = text;
  if (className) td.className = className;
  return td;
}

function linkCell(text: string, href: string, className?: string): HTMLTableCellElement {
  const td = document.createElement('td');
  const a = document.createElement('a');
  a.textContent = text;
  a.href = href;
  td.appendChild(a);
  if (className) td.className = className;
  return td;
}

function bootIndex(): void {
  const dataEl = el<HTMLScriptElement>('cars-data');
  const tbody = el<HTMLTableSectionElement>('trim-rows');
  if (!dataEl || !tbody) return;

  const items = JSON.parse(dataEl.textContent || '[]') as CarIndexItem[];
  const query = el<HTMLInputElement>('f-query');
  const energy = el<HTMLSelectElement>('f-energy');
  const maxPrice = el<HTMLSelectElement>('f-max-price');
  const sort = el<HTMLSelectElement>('f-sort');
  const count = el<HTMLElement>('result-count');

  const render = (): void => {
    const filter: CarFilter = {
      query: query?.value ?? '',
      energyType: energy?.value || undefined,
      maxPrice: maxPrice?.value ? Number(maxPrice.value) : undefined,
      sort: (sort?.value || undefined) as CarFilter['sort'],
    };
    const list = filterCars(items, filter);
    tbody.replaceChildren();
    for (const it of list) {
      const tr = document.createElement('tr');
      tr.appendChild(
        linkCell(`${it.brand} ${it.series} ${it.name}`, `/series/${it.seriesSlug}.html#trim-${it.id}`)
      );
      tr.appendChild(cell(label('price', it.price), 'num'));
      tr.appendChild(cell(label('energyType', it.energyType)));
      tr.appendChild(cell(label('level', it.level)));
      tr.appendChild(cell(label('cltcRange', it.cltcRange), 'num'));
      tr.appendChild(cell(label('zeroTo100', it.zeroTo100), 'num'));
      tr.appendChild(cell(label('driveType', it.driveType)));
      tbody.appendChild(tr);
    }
    if (count) count.textContent = `共 ${list.length} 个配置`;
  };

  for (const input of [query, energy, maxPrice, sort]) {
    input?.addEventListener('input', render);
    input?.addEventListener('change', render);
  }
  render();
}

function bootCompare(): void {
  const toggle = el<HTMLInputElement>('diff-only');
  const table = el<HTMLElement>('compare-table');
  if (!toggle || !table) return;
  const apply = (): void => {
    table.classList.toggle('diff-only', toggle.checked);
    // 分组内若没有可见的差异行，隐藏分组标题行
    table.querySelectorAll<HTMLTableRowElement>('tr.group-row').forEach((groupRow) => {
      let next = groupRow.nextElementSibling as HTMLTableRowElement | null;
      let hasVisible = false;
      while (next && !next.classList.contains('group-row')) {
        if (!toggle.checked || next.dataset.differs !== '0') hasVisible = true;
        next = next.nextElementSibling as HTMLTableRowElement | null;
      }
      groupRow.style.display = hasVisible ? '' : 'none';
    });
  };
  toggle.addEventListener('change', apply);
  apply();
}

bootIndex();
bootCompare();
