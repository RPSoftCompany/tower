/*
 * Whether the viewport of the tree shows rows while it is scrolled, by two
 * measures:
 *
 * - Painted: every frame the browser paints is recorded, also those painted
 *   by its compositor before the page hears of the scroll. In each, a gap is
 *   a run of pixel lines with nothing drawn on them; the longest is reported.
 *   Rows are 36 px with text and a border, so with rows everywhere it stays
 *   below the height of one. A gap as tall as the viewport is a blank frame.
 * - Page: at each animation frame, the part of the viewport covered by the
 *   rectangles of rows, how many rows and editors there are, and long tasks.
 *   A sample is late when the rows are held in view more than half a viewport
 *   from their place: those of an earlier scroll position. No gap shows then;
 *   it is counted because rows that stand still under a scroll are no better.
 *   Rows just rendered can be off by less, until their heights are measured.
 */

const REGION = '.tower-treegrid__scroller';

const startSampling = (page) =>
	page.evaluate((region) => {
		const scroller = document.querySelector(region);
		const block = scroller.querySelector('.tower-treegrid__block');
		const samples = [];
		const tasks = [];
		const observer = new PerformanceObserver((list) =>
			tasks.push(...list.getEntries().map((el) => el.duration)),
		);
		observer.observe({ type: 'longtask' });
		let running = true;
		let before = performance.now();
		const sample = (now) => {
			const clip = scroller.getBoundingClientRect();
			const bottom = clip.top + scroller.clientHeight;
			let covered = 0;
			for (const row of block.children) {
				const rect = row.getBoundingClientRect();
				covered += Math.max(
					0,
					Math.min(rect.bottom, bottom) - Math.max(rect.top, clip.top),
				);
			}
			const place = block.previousElementSibling.getBoundingClientRect();
			const off = Math.abs(block.getBoundingClientRect().top - place.bottom);
			samples.push({
				off,
				late: off > scroller.clientHeight / 2,
				top: scroller.scrollTop,
				covered: covered / scroller.clientHeight,
				rows: block.children.length,
				editors: block.querySelectorAll('.tower-row').length,
				frame: now - before,
			});
			before = now;
			if (running) next();
		};
		// Once the frame is done: heights are corrected after its callbacks
		const channel = new MessageChannel();
		channel.port1.onmessage = ({ data }) => {
			// A drag of the scrollbar can move on before this: then the rows of
			// that position are not due before the next frame
			if (scroller.scrollTop === data.top) sample(data.now);
			else if (running) next();
		};
		const next = () =>
			requestAnimationFrame((now) =>
				channel.port2.postMessage({ now, top: scroller.scrollTop }),
			);
		next();
		window.stopTreeSampling = () => {
			running = false;
			observer.disconnect();
			return { samples, tasks };
		};
	}, REGION);

/** Longest run of undrawn pixel lines in each frame, in CSS pixels. */
const gapsOf = async (context, frames, region) => {
	const page = await context.newPage();
	const gaps = [];
	for (let i = 0; i < frames.length; i += 20) {
		gaps.push(
			...(await page.evaluate(
				async ([images, { x, y, width, height, pageWidth }]) => {
					const result = [];
					for (const image of images) {
						const blob = await (
							await fetch(`data:image/jpeg;base64,${image}`)
						).blob();
						const bitmap = await createImageBitmap(blob);
						const scale = bitmap.width / pageWidth;
						const canvas = new OffscreenCanvas(
							Math.floor(width * scale),
							Math.floor(height * scale),
						);
						const context = canvas.getContext('2d');
						context.drawImage(bitmap, -x * scale, -y * scale);
						const { data } = context.getImageData(
							0,
							0,
							canvas.width,
							canvas.height,
						);
						let longest = 0;
						let run = 0;
						for (let line = 0; line < canvas.height; line++) {
							let low = 255;
							let high = 0;
							const start = line * canvas.width * 4;
							for (let at = start; at < start + canvas.width * 4; at += 4) {
								low = Math.min(low, data[at]);
								high = Math.max(high, data[at]);
							}
							// Text differs from the background by far more than the
							// noise of the compression
							run = high - low < 40 ? run + 1 : 0;
							longest = Math.max(longest, run);
						}
						result.push(longest / scale);
					}
					return result;
				},
				[frames.slice(i, i + 20), region],
			)),
		);
	}
	await page.close();
	return gaps;
};

/** Most samples in a row that were late: how long the rows stood still. */
const longestLateRun = (samples) => {
	let longest = 0;
	let run = 0;
	for (const { late } of samples) {
		run = late ? run + 1 : 0;
		longest = Math.max(longest, run);
	}
	return longest;
};

/** Scrolls with a gesture and measures what was shown meanwhile. */
export const measureScroll = async (page, gesture) => {
	const region = await page.locator(REGION).evaluate((el) => {
		const { x, y } = el.getBoundingClientRect();
		return {
			x,
			y,
			width: el.clientWidth,
			height: el.clientHeight,
			pageWidth: window.innerWidth,
			scrollHeight: el.scrollHeight,
		};
	});
	const cdp = await page.context().newCDPSession(page);
	const frames = [];
	cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
		frames.push(data);
		cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
	});
	await startSampling(page);
	await cdp.send('Page.startScreencast', {
		format: 'jpeg',
		quality: 70,
		everyNthFrame: 1,
	});
	await gesture(cdp, region);
	await cdp.send('Page.stopScreencast');
	const { samples, tasks } = await page.evaluate(() =>
		window.stopTreeSampling(),
	);
	await cdp.detach();

	const gaps = await gapsOf(page.context(), frames, region);
	const intervals = samples.map((el) => el.frame).sort((a, b) => a - b);
	return {
		viewport: region.height,
		scrolled: Math.round(
			Math.max(...samples.map((el) => el.top)) -
				Math.min(...samples.map((el) => el.top)),
		),
		paintedFrames: frames.length,
		longestGapPx: Math.round(Math.max(0, ...gaps)),
		framesWithGap: gaps.filter((gap) => gap > 72).length,
		blankFrames: gaps.filter((gap) => gap > region.height * 0.9).length,
		pageSamples: samples.length,
		leastCovered: Number(
			Math.min(...samples.map((el) => el.covered)).toFixed(3),
		),
		lateSamples: samples.filter((el) => el.late).length,
		longestLateRun: longestLateRun(samples),
		mostOffPx: Math.round(Math.max(...samples.map((el) => el.off))),
		mostRows: Math.max(...samples.map((el) => el.rows)),
		mostEditors: Math.max(...samples.map((el) => el.editors)),
		frameP95Ms: Math.round(
			intervals[Math.ceil(intervals.length * 0.95) - 1] ?? 0,
		),
		longTasks: tasks.length,
		longestTaskMs: Math.round(Math.max(0, ...tasks)),
	};
};

const centre = ({ x, y, width, height }) => ({
	x: Math.round(x + width / 2),
	y: Math.round(y + height / 2),
});

export const gestures = {
	wheel: (cdp, region) =>
		cdp.send('Input.synthesizeScrollGesture', {
			...centre(region),
			yDistance: -9000,
			speed: 4000,
			gestureSourceType: 'mouse',
		}),
	// Repeated flicks, faster than anyone reads
	fastWheel: (cdp, region) =>
		cdp.send('Input.synthesizeScrollGesture', {
			...centre(region),
			yDistance: -6000,
			speed: 20000,
			repeatCount: 4,
			repeatDelayMs: 50,
			gestureSourceType: 'mouse',
		}),
	// Swipes of a finger, each let go while it moves; needs a touch screen
	touch: async (cdp, region) => {
		const { x, y } = centre(region);
		const reach = region.height * 0.4;
		for (let swipe = 0; swipe < 12; swipe++) {
			const touch = (type, at) =>
				cdp.send('Input.dispatchTouchEvent', {
					type,
					touchPoints: at === undefined ? [] : [{ x, y: at }],
				});
			await touch('touchStart', y + reach);
			for (let step = 1; step <= 8; step++) {
				await touch('touchMove', y + reach - (step / 8) * reach * 2);
			}
			await touch('touchEnd');
			await new Promise((resolve) => setTimeout(resolve, 60));
		}
	},
	directions: async (cdp, region) => {
		for (const yDistance of [-3000, 2000, -3000, 2500, -2000]) {
			await cdp.send('Input.synthesizeScrollGesture', {
				...centre(region),
				yDistance,
				speed: 12000,
				gestureSourceType: 'mouse',
			});
		}
	},
	// Down and up the whole of the rows, needing a visible scrollbar
	scrollbar: async (cdp, { x, y, width, height }) => {
		const event = (type, at) =>
			cdp.send('Input.dispatchMouseEvent', {
				type,
				x: x + width + 5,
				y: at,
				button: 'left',
				buttons: type === 'mouseReleased' ? 0 : 1,
				clickCount: 1,
			});
		await event('mousePressed', y + 4);
		const steps = 90;
		for (let step = 0; step <= steps; step++) {
			const way = 1 - Math.abs((2 * step) / steps - 1);
			await event('mouseMoved', y + 4 + way * (height - 8));
			await new Promise((resolve) => setTimeout(resolve, 12));
		}
		await event('mouseReleased', y + 4);
	},
	keyboard: async (cdp) => {
		for (const [key, times] of [
			['ArrowDown', 80],
			['PageDown', 40],
			['ArrowUp', 40],
		]) {
			for (let i = 0; i < times; i++) {
				await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key });
				// As fast as a held key repeats
				await new Promise((resolve) => setTimeout(resolve, 16));
			}
			await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
		}
	},
};
