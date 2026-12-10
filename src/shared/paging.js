'use strict';

/*
 * The page size of every paged list (CONVENTIONS.md, API): 10 rows a page by default (owner, 10/12/2026), on the server
 * and in the browser (public/js/ui/pager.js holds the same number). A client may ask for another pageSize only where a
 * screen needs it, never above MAX_PAGE_SIZE. Exports are not paged.
 *
 *   const { PAGE_SIZE, pageOf } = require('../../shared/paging');
 *   const { page, pageSize } = pageOf(req.query);   // whole numbers, page >= 1, 1 <= pageSize <= MAX_PAGE_SIZE
 */
const PAGE_SIZE = 10;
const MAX_PAGE_SIZE = 100;

function pageOf(query = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Number.parseInt(query.pageSize, 10) || PAGE_SIZE));
  return { page, pageSize };
}

module.exports = { PAGE_SIZE, MAX_PAGE_SIZE, pageOf };
