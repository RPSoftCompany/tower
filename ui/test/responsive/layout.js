/*
 * What makes a layout unusable, measured in the page. An overflow of the page
 * is not enough: most damage is inside panels, which hide or scroll it.
 *
 * overflow  the page is wider than the window
 * crushed   text of a few letters in a line
 * narrow    a field too narrow to read or type in
 * clipped   a control outside the window or cut off by its panel
 * overlap   a control over its neighbour
 * squeezed  a panel that scrolls on its own, with less than 240 px of it in sight
 * target    controls under 24 px too close to another (WCAG 2.2, 2.5.8)
 *
 * Runs in the page: it can only use what is inside.
 */
export const measureLayout = () => {
	// Where wide data may be scrolled sideways, and tabs with their own arrows
	const SIDEWAYS = '.tower-compare, .q-tabs, .ace_editor';
	const CONTROLS =
		'button, a[href], input:not([type=hidden]), textarea, [role=button], [role=tab], [role=switch]';
	const found = [];
	const add = (kind, el, detail) =>
		found.push({ kind, what: `${nameOf(el)}: ${detail}` });
	const nameOf = (el) => {
		const label =
			el.getAttribute('aria-label') ||
			el.innerText?.trim().replace(/\s+/g, ' ') ||
			String(el.className).split(' ')[0] ||
			el.tagName;
		return label.slice(0, 50);
	};
	const visible = (el) =>
		el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) &&
		!el.closest('.sr-only, [aria-hidden=true]');
	const round = Math.round;

	const width = document.documentElement.clientWidth;
	const page = document.documentElement.scrollWidth;
	if (page > width + 1) add('overflow', document.body, `${page} of ${width}`);

	// Text
	const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) {
		const text = walker.currentNode.data.trim();
		const el = walker.currentNode.parentElement;
		if (text.length < 8 || !visible(el) || el.closest('.q-icon, .ace_editor')) {
			continue;
		}
		const range = document.createRange();
		range.selectNodeContents(walker.currentNode);
		const lines = new Set(
			[...range.getClientRects()].map((rect) => round(rect.top)),
		).size;
		if (lines >= 4 && text.length / lines < 7) {
			add('crushed', el, `${lines} lines`);
		}
	}

	// Fields. Inside a select the input is as wide as what is typed
	for (const el of document.querySelectorAll(
		'input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]), textarea',
	)) {
		if (!visible(el) || el.closest('.ace_editor')) continue;
		const field = el.closest('.q-field') ?? el;
		const box = round(field.getBoundingClientRect().width);
		const inner = round(el.getBoundingClientRect().width);
		const select = el.getAttribute('role') === 'combobox';
		if (box < 110 || (!select && inner < 60)) {
			add('narrow', el, `${select ? box : inner} px`);
		}
	}

	// Controls that cannot be seen, even after scrolling down
	const controls = [...document.querySelectorAll(CONTROLS)].filter(visible);
	for (const el of controls) {
		if (el.closest(SIDEWAYS)) continue;
		const rect = el.getBoundingClientRect();
		if (!rect.width || !rect.height) continue;
		let left = 0;
		let right = width;
		for (let up = el.parentElement; up; up = up.parentElement) {
			if (getComputedStyle(up).overflowX === 'visible') continue;
			const limit = up.getBoundingClientRect();
			left = Math.max(left, limit.left);
			right = Math.min(right, limit.right);
		}
		if (rect.right > right + 2 || rect.left < left - 2) {
			add('clipped', el, `${round(rect.left)}-${round(rect.right)} px`);
		}
	}

	// Neighbours in a row, with the text that runs out of them
	const extent = (el) => {
		const box = el.getBoundingClientRect();
		let { left, right } = box;
		const texts = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
		while (texts.nextNode()) {
			const range = document.createRange();
			range.selectNodeContents(texts.currentNode);
			const text = range.getBoundingClientRect();
			if (!text.width || !visible(texts.currentNode.parentElement)) continue;
			// Cut off, such as with an ellipsis: only what is seen counts
			let [from, to] = [text.left, text.right];
			for (let up = texts.currentNode.parentElement; ; up = up.parentElement) {
				if (getComputedStyle(up).overflowX !== 'visible') {
					const limit = up.getBoundingClientRect();
					from = Math.max(from, limit.left);
					to = Math.min(to, limit.right);
				}
				if (up === el) break;
			}
			left = Math.min(left, from);
			right = Math.max(right, to);
		}
		return { left, right, top: box.top, bottom: box.bottom };
	};
	for (const el of controls) {
		const row = el.parentElement;
		if (!row || getComputedStyle(row).display !== 'flex') continue;
		const mine = el.getBoundingClientRect();
		for (const other of row.children) {
			if (other === el || other.contains(el) || !visible(other)) continue;
			if (/absolute|fixed/.test(getComputedStyle(other).position)) continue;
			const theirs = extent(other);
			const x =
				Math.min(mine.right, theirs.right) - Math.max(mine.left, theirs.left);
			const y =
				Math.min(mine.bottom, theirs.bottom) - Math.max(mine.top, theirs.top);
			if (x > 3 && y > 3) add('overlap', el, `${round(x)} px over a neighbour`);
		}
	}

	// Panels scrolled on their own. Menus and lists of options are small
	for (const el of document.querySelectorAll('main *, .q-page-container *')) {
		if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
		if (!visible(el) || el.matches('textarea')) continue;
		const hidden = el.scrollHeight - el.clientHeight;
		const seen =
			Math.min(el.getBoundingClientRect().bottom, innerHeight) -
			Math.max(el.getBoundingClientRect().top, 0);
		if (hidden > 80 && seen < 240 && el.clientHeight < innerHeight * 0.7) {
			add(
				'squeezed',
				el,
				`${round(Math.max(seen, 0))} of ${el.scrollHeight} px`,
			);
		}
	}

	// Small targets need 24 px around their centre. Controls in a label, such as
	// a checkbox, have the label as their target
	const targets = controls
		.filter((el) => !el.matches('input, textarea') && !el.closest('p, label'))
		.map((el) => ({ el, rect: el.getBoundingClientRect() }));
	for (const { el, rect } of targets) {
		if (!rect.width || (rect.width >= 24 && rect.height >= 24)) continue;
		const x = rect.left + rect.width / 2;
		const y = rect.top + rect.height / 2;
		const crowded = targets.some((other) => {
			if (other.el === el || other.el.contains(el) || el.contains(other.el)) {
				return false;
			}
			const dx = Math.max(other.rect.left - x, x - other.rect.right, 0);
			const dy = Math.max(other.rect.top - y, y - other.rect.bottom, 0);
			return Math.hypot(dx, dy) < 12;
		});
		if (crowded) {
			add('target', el, `${round(rect.width)}×${round(rect.height)} px`);
		}
	}
	return found;
};
