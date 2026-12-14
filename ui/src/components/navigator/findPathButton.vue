<template>
	<!-- Opens Find path; the shortcut is shown, and works from anywhere -->
	<q-btn
		:aria-keyshortcuts="shortcutKeys()"
		class="tower-btn-secondary tower-find-path"
		flat
		no-caps
		@click="finder.show()"
	>
		<q-icon name="sym_o_search" size="1rem" />
		<span>Find path</span>
		<kbd class="tower-kbd">{{ shortcutText() }}</kbd>
	</q-btn>
</template>

<script lang="ts" setup>
import { pathFinderStore, shortcutKeys, shortcutText } from 'stores/pathFinder';

const finder = pathFinderStore();
</script>
