<template>
	<!-- Pins the path shown, or unpins it; nothing else changes -->
	<q-btn
		:aria-label="pinned ? 'Unpin this path' : 'Pin this path'"
		:aria-pressed="pinned"
		:class="{ 'tower-pin--on': pinned }"
		:disable="busy"
		class="tower-btn-secondary tower-pin"
		flat
		@click="toggle"
	>
		<q-icon :class="{ filled: pinned }" name="sym_o_star" size="1.125rem" />
		<q-tooltip>{{ pinned ? 'Unpin this path' : 'Pin this path' }}</q-tooltip>
	</q-btn>
</template>

<script lang="ts" setup>
import { computed, ref } from 'vue';
import { useQuasar } from 'quasar';
import { towerAxios } from 'boot/axios';
import { PathValues, pathPreferencesStore } from 'stores/pathPreferences';

const props = defineProps<{ path: PathValues }>();

const preferencesSt = pathPreferencesStore();
const $q = useQuasar();
const busy = ref(false);

const pinned = computed(() => preferencesSt.isPinned(props.path));

const toggle = async () => {
	busy.value = true;
	try {
		if (pinned.value) {
			await preferencesSt.unpin(towerAxios, props.path);
		} else {
			await preferencesSt.pin(towerAxios, props.path);
		}
	} catch (e: any) {
		$q.notify({
			type: 'negative',
			message:
				e?.response?.data?.message ??
				(pinned.value
					? 'The path could not be unpinned.'
					: 'The path could not be pinned.'),
		});
	} finally {
		busy.value = false;
	}
};
</script>
