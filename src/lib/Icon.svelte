<script lang="ts">
	let { name, size = 18 }: { name: string; size?: number } = $props();
	const P: Record<string, string> = {
		agents: 'M4 6h16M4 12h10M4 18h13',
		chat: 'M4 5h16v11H9l-5 4z',
		files: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
		memory: 'M12 3a5 5 0 0 0-5 5c0 1.6.8 3 2 4v3h6v-3c1.2-1 2-2.4 2-4a5 5 0 0 0-5-5zM9.5 18h5M10.5 21h3',
		preview: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
		search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
		close: 'M6 6l12 12M18 6L6 18',
		max: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
		min: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
		folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
		file: 'M6 3h8l4 4v14H6zM14 3v4h4',
		image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.5 9.5a1 1 0 1 0 0-.01',
		chev: 'M9 6l6 6-6 6',
		up: 'M12 19V5M6 11l6-6 6 6',
		home: 'M3 11l9-8 9 8M5 10v10h14V10',
		ext: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
		brain: 'M12 3a5 5 0 0 0-5 5c0 1.6.8 3 2 4v3h6v-3c1.2-1 2-2.4 2-4a5 5 0 0 0-5-5z',
		side: 'M4 4h16v16H4zM9 4v16',
		refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
		copy: 'M8 8h12v12H8zM4 16V4h12',
		think: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z',
		term: 'M4 5h16v14H4zM7 9l3 3-3 3M12 15h5',
		send: 'M4 12l16-8-6 16-2-7z',
		plus: 'M12 5v14M5 12h14',
		map: 'M5 6a2 2 0 1 0 0 .01M19 6a2 2 0 1 0 0 .01M12 18a2 2 0 1 0 0 .01M7 6h10M6 8l5 8M18 8l-5 8',
		grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'
	};
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
	<path d={P[name] ?? ''} />
</svg>
