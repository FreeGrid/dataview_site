(function () {
  const STORAGE_PREFIX = "dv-widths:";
  let dataPromise = null;

  const scriptEl = document.currentScript || document.querySelector('script[src*="dataview.js"]');
  const scriptUrl = scriptEl ? scriptEl.src : window.location.href;
  const indexUrl = new URL('papers.json', scriptUrl).href;

  function loadData() {
    if (dataPromise) {
      return dataPromise;
    }
    dataPromise = fetch(indexUrl).then((resp) => {
      if (!resp.ok) {
        throw new Error(`Failed to load papers.json (${resp.status})`);
      }
      return resp.json();
    });
    return dataPromise;
  }

  function initDataview() {
    const codeBlocks = Array.from(document.querySelectorAll("pre code.language-dataview"));
    if (!codeBlocks.length) {
      return;
    }
    loadData()
      .then((data) => {
        const manager = new DataviewManager(data || []);
        manager.enhance(codeBlocks);
      })
      .catch((err) => {
        console.error(err);
        codeBlocks.forEach((block) => DataviewManager.renderError(block, err.message));
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initDataview);
  } else {
    initDataview();
  }
  if (window.document$ && typeof window.document$.subscribe === "function") {
    window.document$.subscribe(() => initDataview());
  }
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("DOMContentSwitch", initDataview);
  }

  class DataviewManager {
    constructor(data) {
      this.data = Array.isArray(data) ? data : [];
    }

    enhance(blocks) {
      blocks.forEach((block) => {
        const pre = block.closest('pre');
        if (!pre) {
          return;
        }
        let spec;
        try {
          spec = parseSpec(block.textContent || "");
        } catch (error) {
          DataviewManager.renderError(block, error.message);
          return;
        }

        const container = document.createElement('div');
        container.className = 'dv-block';
        pre.parentNode.replaceChild(container, pre);

        if (spec.hasAggregation) {
          const warning = document.createElement('div');
          warning.className = 'dv-warning';
          warning.textContent = 'Aggregations such as count() are not implemented yet. This block will render once grouping support ships.';
          container.appendChild(warning);
          return;
        }

        new DataviewTable(container, spec, this.data);
      });
    }

    static renderError(codeNode, message) {
      const pre = codeNode.closest('pre');
      const errorBox = document.createElement('div');
      errorBox.className = 'dv-error';
      errorBox.textContent = `Dataview block error: ${message}`;
      if (pre && pre.parentNode) {
        pre.parentNode.replaceChild(errorBox, pre);
      }
    }
  }

  class DataviewTable {
    constructor(container, spec, data) {
      this.container = container;
      this.spec = spec;
      this.data = Array.isArray(data) ? data : [];
      this.state = {
        hiddenColumns: new Set(),
        columnFilters: {},
        search: '',
        rowsPerPage: 10,
        currentPage: 1,
        sort: [],
        filtersVisible: false,
        tagFilter: null,
      };
      this.columns = spec.columns.concat([{
        type: 'page',
        label: 'Page',
        field: 'path',
        id: `page:${spec.id}`,
      }]);
      this.columns.forEach((column, index) => {
        column.index = index;
        column.key = column.id || `${column.type}:${column.label}:${index}`;
      });
      this.columnsByKey = this.columns.reduce((acc, col) => {
        acc[col.key] = col;
        return acc;
      }, {});
      this.widths = loadWidths(spec.id);
      this.buildUI();
      this.refresh();
    }

    buildUI() {
      this.toolbar = this.buildToolbar();
      this.tableWrapper = document.createElement('div');
      this.tableWrapper.className = 'dv-table-wrapper';
      this.pagination = this.buildPagination();
      this.container.append(this.toolbar, this.tableWrapper, this.pagination);
    }

    buildToolbar() {
      const toolbar = document.createElement('div');
      toolbar.className = 'dv-toolbar';

      // Search
      const search = document.createElement('input');
      search.type = 'search';
      search.placeholder = 'Search';
      search.setAttribute('aria-label', 'Search rows');
      search.addEventListener('input', debounce(() => {
        this.state.search = search.value.trim().toLowerCase();
        this.state.currentPage = 1;
        this.refresh();
      }, 200));
      toolbar.appendChild(search);

      // Tag filter badge
      this.tagBadge = document.createElement('button');
      this.tagBadge.type = 'button';
      this.tagBadge.className = 'dv-tag-filter';
      this.tagBadge.hidden = true;
      this.tagBadge.addEventListener('click', () => {
        this.state.tagFilter = null;
        this.refresh();
      });
      toolbar.appendChild(this.tagBadge);

      // Columns menu
      const columnWrapper = document.createElement('div');
      columnWrapper.style.position = 'relative';
      const columnBtn = document.createElement('button');
      columnBtn.type = 'button';
      columnBtn.textContent = 'Show/Hide Columns';
      const menu = document.createElement('div');
      menu.className = 'dv-columns-menu';
      menu.hidden = true;
      columnWrapper.append(columnBtn, menu);
      columnBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        menu.hidden = !menu.hidden;
      });
      document.addEventListener('click', (event) => {
        if (!columnWrapper.contains(event.target)) {
          menu.hidden = true;
        }
      });
      this.columnsMenu = menu;
      this.syncColumnsMenu();
      toolbar.appendChild(columnWrapper);

      // Filter toggle
      const filterBtn = document.createElement('button');
      filterBtn.type = 'button';
      filterBtn.textContent = 'Column Filters';
      filterBtn.setAttribute('aria-pressed', 'false');
      filterBtn.addEventListener('click', () => {
        this.state.filtersVisible = !this.state.filtersVisible;
        filterBtn.setAttribute('aria-pressed', String(this.state.filtersVisible));
        this.refresh();
      });
      toolbar.appendChild(filterBtn);

      // Export button
      const exportBtn = document.createElement('button');
      exportBtn.type = 'button';
      exportBtn.textContent = 'Export CSV';
      exportBtn.addEventListener('click', () => this.exportCsv());
      toolbar.appendChild(exportBtn);

      // Rows per page
      const rowsLabel = document.createElement('label');
      rowsLabel.textContent = 'Rows:';
      const rowsSelect = document.createElement('select');
      ['10', '25', '50', '100', '0'].forEach((value) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value === '0' ? 'All' : value;
        if (value === '10') {
          option.selected = true;
        }
        rowsSelect.appendChild(option);
      });
      rowsSelect.addEventListener('change', () => {
        const numeric = Number(rowsSelect.value);
        this.state.rowsPerPage = numeric === 0 ? Infinity : numeric;
        this.state.currentPage = 1;
        this.refresh();
      });
      rowsLabel.appendChild(rowsSelect);
      toolbar.appendChild(rowsLabel);

      // Density toggle
      const densityLabel = document.createElement('label');
      densityLabel.className = 'dv-toggle';
      const densityCheckbox = document.createElement('input');
      densityCheckbox.type = 'checkbox';
      densityCheckbox.addEventListener('change', () => {
        this.container.classList.toggle('dv-compact', densityCheckbox.checked);
      });
      densityLabel.append(densityCheckbox, document.createTextNode('Compact'));
      toolbar.appendChild(densityLabel);

      return toolbar;
    }

    syncColumnsMenu() {
      if (!this.columnsMenu) {
        return;
      }
      this.columnsMenu.innerHTML = '';
      this.columns.forEach((column) => {
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = !this.state.hiddenColumns.has(column.key);
        checkbox.addEventListener('change', () => {
          if (!checkbox.checked) {
            this.state.hiddenColumns.add(column.key);
            if (this.getVisibleColumns().length === 0) {
              // Always keep at least one column visible
              this.state.hiddenColumns.delete(column.key);
              checkbox.checked = true;
              return;
            }
          } else {
            this.state.hiddenColumns.delete(column.key);
          }
          this.refresh();
        });
        label.append(checkbox, document.createTextNode(column.label));
        this.columnsMenu.appendChild(label);
      });
    }

    buildPagination() {
      const pagination = document.createElement('div');
      pagination.className = 'dv-pagination';
      this.paginationSummary = document.createElement('div');
      const controls = document.createElement('div');
      const prev = document.createElement('button');
      prev.type = 'button';
      prev.textContent = 'Prev';
      prev.addEventListener('click', () => this.setPage(this.state.currentPage - 1));
      const next = document.createElement('button');
      next.type = 'button';
      next.textContent = 'Next';
      next.addEventListener('click', () => this.setPage(this.state.currentPage + 1));
      controls.append(prev, next);
      this.prevBtn = prev;
      this.nextBtn = next;
      pagination.append(this.paginationSummary, controls);
      return pagination;
    }

    refresh() {
      this.syncColumnsMenu();
      const filtered = this.filterRows();
      this.lastFilteredRows = filtered;
      const visibleColumns = this.getVisibleColumns();
      if (this.state.currentPage < 1) {
        this.state.currentPage = 1;
      }
      const rowsPerPage = this.state.rowsPerPage;
      const totalPages = !isFinite(rowsPerPage) ? 1 : Math.max(1, Math.ceil(filtered.length / rowsPerPage));
      if (this.state.currentPage > totalPages) {
        this.state.currentPage = totalPages;
      }
      const pagedRows = this.paginate(filtered);
      this.renderTable(pagedRows, visibleColumns);
      this.updatePagination(filtered.length);
      this.updateTagBadge();
    }

    filterRows() {
      const folder = this.spec.folderKey;
      const base = this.data.filter((row) => rowBelongsToFolder(row, folder));
      const whereFiltered = base.filter((row) => matchesWhere(row, this.spec.where));
      const tagFiltered = this.state.tagFilter
        ? whereFiltered.filter((row) => hasTag(row, this.state.tagFilter))
        : whereFiltered;
      const searched = this.state.search
        ? tagFiltered.filter((row) => rowMatchesSearch(row, this.state.search))
        : tagFiltered;
      const columnFiltered = searched.filter((row) => this.matchesColumnFilters(row));
      const sorted = this.sortRows(columnFiltered.slice());
      return sorted;
    }

    matchesColumnFilters(row) {
      return Object.entries(this.state.columnFilters).every(([key, value]) => {
        if (!value) {
          return true;
        }
        const column = this.columnsByKey[key];
        if (!column) {
          return true;
        }
        const evaluated = evaluateColumn(row, column);
        const text = String(evaluated.display ?? '').toLowerCase();
        return text.includes(value.toLowerCase());
      });
    }

    paginate(rows) {
      const size = this.state.rowsPerPage;
      if (!isFinite(size)) {
        return rows;
      }
      const start = (this.state.currentPage - 1) * size;
      return rows.slice(start, start + size);
    }

    renderTable(rows, visibleColumns) {
      this.tableWrapper.innerHTML = '';
      const table = document.createElement('table');
      table.className = 'dv-table';
      table.setAttribute('role', 'table');

      const colgroup = document.createElement('colgroup');
      visibleColumns.forEach((column) => {
        const colEl = document.createElement('col');
        if (this.widths[column.key]) {
          colEl.style.width = `${this.widths[column.key]}px`;
        }
        colgroup.appendChild(colEl);
      });
      table.appendChild(colgroup);

      const thead = document.createElement('thead');
      const headerRow = document.createElement('tr');
      visibleColumns.forEach((column, idx) => {
        const th = document.createElement('th');
        th.scope = 'col';
        th.dataset.columnId = column.key;
        const wrapper = document.createElement('div');
        wrapper.className = 'dv-heading-content';
        wrapper.textContent = column.label;
        const sortIndicator = document.createElement('span');
        sortIndicator.className = 'dv-sort-indicator';
        sortIndicator.textContent = this.getSortIndicator(column.key);
        if (sortIndicator.textContent) {
          wrapper.appendChild(sortIndicator);
        }
        th.appendChild(wrapper);
        th.addEventListener('click', (event) => this.onHeaderClick(event, column));
        const handle = document.createElement('span');
        handle.className = 'dv-resize-handle';
        handle.addEventListener('mousedown', (event) => this.startResize(event, column));
        th.appendChild(handle);
        headerRow.appendChild(th);
      });
      thead.appendChild(headerRow);

      if (this.state.filtersVisible) {
        const filterRow = document.createElement('tr');
        filterRow.className = 'dv-filters-row';
        visibleColumns.forEach((column) => {
          const th = document.createElement('th');
          const input = document.createElement('input');
          input.type = 'search';
          input.placeholder = 'Filter';
          input.value = this.state.columnFilters[column.key] || '';
          input.addEventListener('input', debounce(() => {
            this.state.columnFilters[column.key] = input.value;
            this.state.currentPage = 1;
            this.refresh();
          }, 200));
          input.addEventListener('click', (event) => event.stopPropagation());
          th.appendChild(input);
          filterRow.appendChild(th);
        });
        thead.appendChild(filterRow);
      }

      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      if (!rows.length) {
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = Math.max(1, visibleColumns.length);
        td.textContent = 'No rows match this query.';
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        rows.forEach((row) => {
          const tr = document.createElement('tr');
          visibleColumns.forEach((column) => {
            const td = document.createElement('td');
            const cell = evaluateColumn(row, column);
            renderCell(td, cell, column, row, this);
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
      }
      table.appendChild(tbody);
      this.tableWrapper.appendChild(table);
      this.tableElement = table;
    }

    onHeaderClick(event, column) {
      if (event.target.classList && event.target.classList.contains('dv-resize-handle')) {
        return;
      }
      const additive = event.shiftKey;
      const existing = this.state.sort.find((rule) => rule.columnKey === column.key);
      let nextDirection = 'ASC';
      if (existing) {
        nextDirection = existing.direction === 'ASC' ? 'DESC' : existing.direction === 'DESC' ? null : 'ASC';
      }
      const nextSort = (additive ? this.state.sort.filter((rule) => rule.columnKey !== column.key) : [])
        .filter(Boolean);
      if (nextDirection) {
        nextSort.push({ columnKey: column.key, direction: nextDirection });
      }
      this.state.sort = nextSort;
      this.refresh();
    }

    startResize(event, column) {
      event.stopPropagation();
      event.preventDefault();
      if (!this.tableElement) {
        return;
      }
      const visibleColumns = this.getVisibleColumns();
      const colIndex = visibleColumns.findIndex((col) => col.key === column.key);
      if (colIndex === -1) {
        return;
      }
      const colEl = this.tableElement.querySelectorAll('colgroup col')[colIndex];
      if (!colEl) {
        return;
      }
      const startX = event.clientX;
      const startWidth = colEl.getBoundingClientRect().width;
      const onMove = (moveEvent) => {
        const delta = moveEvent.clientX - startX;
        const width = Math.max(80, startWidth + delta);
        colEl.style.width = `${width}px`;
        this.widths[column.key] = width;
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        persistWidths(this.spec.id, this.widths);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    }

    sortRows(rows) {
      const queue = this.state.sort.length
        ? this.state.sort.map((rule) => ({ type: 'column', column: this.columnsByKey[rule.columnKey], direction: rule.direction }))
        : this.spec.sort.map((rule) => ({ type: 'field', field: rule.field, direction: rule.direction }));
      if (!queue.length) {
        return rows;
      }
      return rows.sort((a, b) => compareRows(a, b, queue));
    }

    getSortIndicator(columnKey) {
      const index = this.state.sort.findIndex((rule) => rule.columnKey === columnKey);
      if (index === -1) {
        return '';
      }
      const direction = this.state.sort[index].direction;
      const symbol = direction === 'DESC' ? '▼' : '▲';
      return this.state.sort.length > 1 ? `${symbol}${index + 1}` : symbol;
    }

    getVisibleColumns() {
      return this.columns.filter((column) => !this.state.hiddenColumns.has(column.key));
    }

    updatePagination(total) {
      const perPage = this.state.rowsPerPage;
      const current = this.state.currentPage;
      const totalPages = !isFinite(perPage) ? 1 : Math.max(1, Math.ceil(total / perPage));
      const start = !total ? 0 : !isFinite(perPage) ? 1 : (current - 1) * perPage + 1;
      const end = !total
        ? 0
        : !isFinite(perPage)
        ? total
        : Math.min(total, current * perPage);
      this.paginationSummary.textContent = `Showing ${start}-${end} of ${total}`;
      this.prevBtn.disabled = current <= 1;
      this.nextBtn.disabled = current >= totalPages;
    }

    setPage(page) {
      if (page < 1) {
        return;
      }
      if (!isFinite(this.state.rowsPerPage)) {
        return;
      }
      const totalPages = Math.max(1, Math.ceil(this.lastFilteredRows.length / this.state.rowsPerPage));
      if (page > totalPages) {
        return;
      }
      this.state.currentPage = page;
      this.refresh();
    }

    updateTagBadge() {
      if (this.state.tagFilter) {
        this.tagBadge.hidden = false;
        this.tagBadge.textContent = `Tag: ${this.state.tagFilter} ×`;
      } else {
        this.tagBadge.hidden = true;
      }
    }

    exportCsv() {
      const rows = this.lastFilteredRows || [];
      if (!rows.length) {
        return;
      }
      const columns = this.getVisibleColumns();
      const header = columns.map((col) => escapeCsv(col.label)).join(',');
      const body = rows.map((row) => {
        return columns
          .map((col) => {
            const cell = evaluateColumn(row, col);
            return escapeCsv(String(cell.display ?? ''));
          })
          .join(',');
      });
      const csv = [header].concat(body).join('\n');
      const blob = new Blob([csv], { type: 'text/csv' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${this.spec.id}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 500);
    }
  }

  function splitColumns(section) {
    const entries = [];
    let buffer = '';
    let depth = 0;
    let quote = null;
    for (const char of section) {
      if (char === '"' || char === '\'') {
        if (quote === char) {
          quote = null;
        } else if (!quote) {
          quote = char;
        }
      } else if (!quote) {
        if (char === '(') {
          depth += 1;
        } else if (char === ')' && depth > 0) {
          depth -= 1;
        } else if (char === ',' && depth === 0) {
          if (buffer.trim()) {
            entries.push(buffer.trim());
          }
          buffer = '';
          continue;
        }
      }
      buffer += char;
    }
    if (buffer.trim()) {
      entries.push(buffer.trim());
    }
    return entries.filter(Boolean);
  }

  function parseColumns(section) {
    const cleaned = section.replace(/\n+/g, ' ').trim();
    if (!cleaned) {
      throw new Error('TABLE clause cannot be empty');
    }
    const items = splitColumns(cleaned);
    return items.map((item, index) => {
      const asMatch = item.match(/^(.*?)(?:\s+AS\s+(["\'])(.+?)\2)?$/i);
      const rawExpr = (asMatch ? asMatch[1] : item).trim();
      const label = asMatch && asMatch[3] ? asMatch[3] : rawExpr;
      if (/^count\s*\(\s*\)$/i.test(rawExpr)) {
        return { type: 'count', label, id: `count:${index}` };
      }
      const joinMatch = rawExpr.match(/^join\s*\(\s*([a-zA-Z0-9_]+)\s*,\s*(["\'])(.*?)\2\s*\)$/i);
      if (joinMatch) {
        return {
          type: 'join',
          field: joinMatch[1],
          separator: joinMatch[3],
          label,
          id: `join:${joinMatch[1]}:${index}`,
        };
      }
      return {
        type: 'field',
        field: rawExpr,
        label,
        id: `field:${rawExpr}:${index}`,
      };
    });
  }

  function parseSpec(rawText) {
    const text = (rawText || '').trim();
    if (!text.toUpperCase().startsWith('TABLE')) {
      throw new Error('Dataview block must start with TABLE');
    }
    const upper = text.toUpperCase();
    const tableIdx = upper.indexOf('TABLE');
    const fromIdx = upper.indexOf('FROM', tableIdx);
    if (fromIdx === -1) {
      throw new Error('Missing FROM clause');
    }
    const whereIdx = upper.indexOf('WHERE', fromIdx);
    const sortIdx = upper.indexOf('SORT', fromIdx);

    const tableSection = text.slice(tableIdx + 5, fromIdx).trim();
    const boundaries = [text.length];
    if (whereIdx !== -1) {
      boundaries.push(whereIdx);
    }
    if (sortIdx !== -1) {
      boundaries.push(sortIdx);
    }
    const fromEnd = Math.min(...boundaries);
    const fromSection = text.slice(fromIdx + 4, fromEnd).trim();
    let whereSection = '';
    let sortSection = '';
    if (whereIdx !== -1) {
      const whereEnd = sortIdx !== -1 && sortIdx > whereIdx ? sortIdx : text.length;
      whereSection = text.slice(whereIdx + 5, whereEnd).trim();
    }
    if (sortIdx !== -1) {
      sortSection = text.slice(sortIdx + 4).trim();
    }

    const columns = parseColumns(tableSection);
    const folder = parseFrom(fromSection);
    const where = whereSection ? parseWhere(whereSection) : null;
    const sort = sortSection ? parseSort(sortSection) : [];
    return {
      id: hashString(text),
      columns,
      from: folder,
      folderKey: normalizeFolder(folder),
      where,
      sort,
      hasAggregation: columns.some((col) => col.type === 'count'),
    };
  }

  function parseFrom(section) {
    let content = section.trim();
    if (!content) {
      throw new Error('FROM clause cannot be empty');
    }
    if ((content.startsWith('"') && content.endsWith('"')) || (content.startsWith('\'') && content.endsWith('\''))) {
      content = content.slice(1, -1);
    }
    return content;
  }

  function parseWhere(section) {
    if (!section) {
      return null;
    }
    const includesMatch = section.match(/^includes\s*\(\s*([a-zA-Z0-9_]+)\s*,\s*(["\'])(.+?)\2\s*\)$/i);
    if (includesMatch) {
      return {
        type: 'includes',
        field: includesMatch[1],
        value: includesMatch[3],
        normalized: includesMatch[3].toLowerCase(),
      };
    }
    const equalityMatch = section.match(/^([a-zA-Z0-9_]+)\s*=\s*(["\'])(.+?)\2$/i);
    if (equalityMatch) {
      const literal = parseLiteral(equalityMatch[3]);
      return {
        type: 'equals',
        field: equalityMatch[1],
        value: literal.value,
        normalized: literal.stringValue,
        numeric: literal.numeric,
      };
    }
    return { type: 'truthy', field: section.trim() };
  }

  function parseLiteral(raw) {
    const value = raw.trim();
    const numeric = Number(value);
    if (!Number.isNaN(numeric)) {
      return { value: numeric, numeric: numeric, stringValue: String(value).toLowerCase() };
    }
    return { value, numeric: null, stringValue: value.toLowerCase() };
  }

  function parseSort(section) {
    const parts = section.split(',').map((part) => part.trim()).filter(Boolean);
    return parts
      .map((part) => {
        const match = part.match(/^([a-zA-Z0-9_]+)(?:\s+(ASC|DESC))?$/i);
        if (!match) {
          return null;
        }
        return {
          field: match[1],
          direction: (match[2] || 'ASC').toUpperCase(),
        };
      })
      .filter(Boolean);
  }

  function normalizeFolder(folder) {
    return folder
      .trim()
      .replace(/^"|"$/g, '')
      .replace(/^'|'$/g, '')
      .replace(/^docs\//i, '')
      .replace(/^\//, '')
      .replace(/\\/g, '/')
      .toLowerCase();
  }

  function rowBelongsToFolder(row, folderKey) {
    if (!folderKey) {
      return true;
    }
    const comparisons = [];
    if (row.source_path) {
      comparisons.push(String(row.source_path).toLowerCase());
    }
    if (row.path) {
      comparisons.push(String(row.path).replace(/^\//, '').toLowerCase());
    }
    const normalized = folderKey.endsWith('/') ? folderKey : `${folderKey}/`;
    return comparisons.some((value) => value.startsWith(normalized));
  }

  function matchesWhere(row, whereClause) {
    if (!whereClause) {
      return true;
    }
    const value = row[whereClause.field];
    switch (whereClause.type) {
      case 'truthy':
        return Boolean(value);
      case 'equals': {
        if (typeof value === 'number' && typeof whereClause.value === 'number') {
          return value === whereClause.value;
        }
        return String(value ?? '').toLowerCase() === whereClause.normalized;
      }
      case 'includes': {
        const list = Array.isArray(value)
          ? value
          : typeof value === 'string'
          ? value.split(/[,;]/)
          : [];
        return list.map((item) => String(item).trim().toLowerCase()).includes(whereClause.normalized);
      }
      default:
        return true;
    }
  }

  function hasTag(row, tag) {
    if (!tag) {
      return true;
    }
    const list = Array.isArray(row.tags) ? row.tags : [];
    return list.some((item) => String(item).toLowerCase() === String(tag).toLowerCase());
  }

  function rowMatchesSearch(row, query) {
    const needle = query.toLowerCase();
    const fields = ['title', 'author', 'journal', 'status', 'tags', 'note'];
    return fields.some((field) => {
      const value = row[field];
      if (value == null) {
        return false;
      }
      if (Array.isArray(value)) {
        return value.some((item) => String(item).toLowerCase().includes(needle));
      }
      return String(value).toLowerCase().includes(needle);
    });
  }

  function evaluateColumn(row, column) {
    if (!column) {
      return { raw: null, display: '' };
    }
    if (column.type === 'page') {
      return { raw: row.path, display: row.path, linkText: row.title || 'Open' };
    }
    if (column.type === 'join') {
      const rawValue = row[column.field];
      if (Array.isArray(rawValue)) {
        return { raw: rawValue, display: rawValue.join(column.separator) };
      }
      if (rawValue == null) {
        return { raw: null, display: '' };
      }
      return { raw: rawValue, display: String(rawValue) };
    }
    if (column.type === 'field') {
      const raw = row[column.field];
      return { raw, display: formatValue(raw) };
    }
    return { raw: null, display: '' };
  }

  function renderCell(td, cell, column, row, tableInstance) {
    if (column.type === 'page') {
      const link = document.createElement('a');
      link.href = encodeURI(cell.raw || '#');
      link.textContent = row.title || 'Open';
      link.title = row.title || cell.raw || 'Open note';
      td.appendChild(link);
      return;
    }
    const isTagsField = column.field && column.field.toLowerCase() === 'tags';
    if (Array.isArray(cell.raw) && isTagsField) {
      const wrapper = document.createElement('div');
      wrapper.className = 'dv-chip-list';
      cell.raw.forEach((value) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'dv-chip';
        chip.textContent = value;
        chip.title = `Filter tag: ${value}`;
        chip.addEventListener('click', () => {
          tableInstance.state.tagFilter = value;
          tableInstance.state.currentPage = 1;
          tableInstance.refresh();
        });
        wrapper.appendChild(chip);
      });
      td.appendChild(wrapper);
      return;
    }
    if (cell.display === undefined || cell.display === null || cell.display === '') {
      td.textContent = '';
      return;
    }
    td.textContent = cell.display;
    td.title = String(cell.display);
  }

  function startOfQueue(queue) {
    return queue && queue.length ? queue : [];
  }

  function compareRows(a, b, queue) {
    const comparisons = startOfQueue(queue);
    for (const rule of comparisons) {
      let valueA;
      let valueB;
      if (rule.type === 'column' && rule.column) {
        valueA = evaluateColumn(a, rule.column).raw;
        valueB = evaluateColumn(b, rule.column).raw;
      } else if (rule.field) {
        valueA = a[rule.field];
        valueB = b[rule.field];
      }
      const comparison = compareValues(valueA, valueB);
      if (comparison !== 0) {
        return rule.direction === 'DESC' ? -comparison : comparison;
      }
    }
    return 0;
  }

  function compareValues(a, b) {
    if (a == null && b == null) {
      return 0;
    }
    if (a == null) {
      return -1;
    }
    if (b == null) {
      return 1;
    }
    if (typeof a === 'number' && typeof b === 'number') {
      return a - b;
    }
    const strA = Array.isArray(a) ? a.join(', ') : String(a);
    const strB = Array.isArray(b) ? b.join(', ') : String(b);
    return strA.localeCompare(strB, undefined, { numeric: true, sensitivity: 'base' });
  }

  function buildStorageKey(id) {
    const page = typeof window !== 'undefined' && window.location ? window.location.pathname : 'dv';
    return `${STORAGE_PREFIX}${page}:${id}`;
  }

  function loadWidths(id) {
    const key = buildStorageKey(id);
    try {
      const stored = localStorage.getItem(key);
      return stored ? JSON.parse(stored) : {};
    } catch (error) {
      console.warn('Unable to read column widths', error);
      return {};
    }
  }

  function persistWidths(id, widths) {
    const key = buildStorageKey(id);
    try {
      localStorage.setItem(key, JSON.stringify(widths));
    } catch (error) {
      console.warn('Unable to persist column widths', error);
    }
  }

  function escapeCsv(value) {
    const escaped = value.replace(/"/g, '""');
    return `"${escaped}"`;
  }

  function formatValue(value) {
    if (value == null) {
      return '';
    }
    if (Array.isArray(value)) {
      return value.join(', ');
    }
    return String(value);
  }

  function hashString(value) {
    let hash = 0;
    for (let i = 0; i < value.length; i += 1) {
      hash = (hash << 5) - hash + value.charCodeAt(i);
      hash |= 0;
    }
    return `dv-${Math.abs(hash)}`;
  }

  function debounce(fn, wait) {
    let handle;
    return function debounced(...args) {
      clearTimeout(handle);
      handle = setTimeout(() => fn.apply(this, args), wait);
    };
  }
})();
