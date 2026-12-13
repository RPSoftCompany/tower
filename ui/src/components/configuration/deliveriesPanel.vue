<!--
  - Copyright RPSoft 2019,2023. All Rights Reserved.
  - This file is part of RPSoft Tower.
  -
  - Tower is free software: you can redistribute it and/or modify
  - it under the terms of the GNU General Public License as published by
  - the Free Software Foundation; either version 3 of the License, or
  - (at your option) any later version.
  -
  - Tower is distributed in the hope that it will be useful,
  - but WITHOUT ANY WARRANTY; without even the implied warranty of
  - MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
  - GNU General Public License for more details.
  -
  - You should have received a copy of the GNU General Public License
  - along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
  -->

<template>
	<!-- The destinations of the configuration shown, as its definitions match
	     it now, with the latest delivery to each -->
	<aside aria-label="Deliveries" class="tower-history tower-deliveries">
		<header class="tower-history__header">
			<h2 class="tower-panel__title tw:flex-1">Deliveries</h2>
			<q-btn
				aria-label="Close deliveries"
				flat
				icon="sym_o_close"
				padding="xs"
				@click="emit('close')"
			/>
		</header>

		<q-dialog v-model="confirming">
			<q-card class="tw:w-120">
				<q-card-section>
					<div class="text-h6">{{ confirmTitle }}</div>
				</q-card-section>
				<q-card-section class="tw:flex tw:flex-col tw:gap-2">
					<div>
						Version #{{ configuration?.version }} is resolved again, with the
						constant variables and secrets as they are now, and sent
						<template v-if="target">to {{ target.destination }}</template>
						<template v-else
							>to {{ sendable.length }}
							{{
								sendable.length === 1 ? 'destination' : 'destinations'
							}}</template
						>.
					</div>
					<div class="tw:text-secondary">
						No version is created, and earlier deliveries stay in the list.
					</div>
				</q-card-section>
				<q-card-actions align="right">
					<q-btn v-close-popup flat label="Cancel" />
					<q-btn
						v-close-popup
						flat
						label="Deliver again"
						@click="redeliver(target)"
					/>
				</q-card-actions>
			</q-card>
		</q-dialog>

		<div class="tower-deliveries__body">
			<div v-if="loading && !loaded" class="tower-history__state">
				<q-spinner size="1.5rem" />
				<span>Loading deliveries</span>
			</div>
			<empty-state
				v-else-if="error"
				error
				icon="sym_o_error"
				text="Check your connection and try again."
				title="Deliveries could not be loaded"
			>
				<q-btn
					class="tower-btn-secondary"
					flat
					label="Try again"
					@click="load"
				/>
			</empty-state>
			<empty-state
				v-else-if="destinations.length === 0"
				icon="sym_o_local_shipping"
				text="No SCP upload or Kubernetes definition matches this configuration."
				title="No destinations"
			/>
			<template v-else>
				<div class="tower-deliveries__summary">
					<span class="tower-meta">
						<span class="tower-meta__version"
							>Version #{{ configuration?.version }}</span
						>
						<span class="tower-meta__item"
							>{{ destinations.length }}
							{{
								destinations.length === 1 ? 'destination' : 'destinations'
							}}</span
						>
					</span>
					<q-btn
						v-if="canRedeliver && sendable.length > 0"
						class="tower-btn-secondary"
						flat
						icon="sym_o_send"
						label="Deliver all again"
						@click="confirm(null)"
					/>
				</div>
				<ul class="tower-deliveries__list" aria-label="Destinations">
					<li
						v-for="item of destinations"
						:key="`${item.connectionId}:${item.definition}`"
						class="tower-deliveries__item"
					>
						<div class="tower-deliveries__line">
							<span class="tower-delivery__integration">{{
								INTEGRATION[item.integration] ?? item.integration
							}}</span>
							<span class="tower-delivery__destination tw:flex-1">{{
								item.destination
							}}</span>
							<q-btn
								v-if="canRedeliver && !item.blocked && item.destinationKey"
								:aria-label="`Deliver again to ${item.destination}`"
								:disable="sending"
								class="tower-token-table__action"
								flat
								icon="sym_o_send"
								padding="xs"
								@click="confirm(item)"
							>
								<q-tooltip>Deliver again</q-tooltip>
							</q-btn>
						</div>
						<div v-if="item.latest" class="tower-deliveries__latest">
							<span
								:class="`tower-outcome--${item.latest.outcome}`"
								class="tower-outcome"
								:title="OUTCOME_TEXT[item.latest.outcome]"
								>{{ OUTCOME[item.latest.outcome] }}</span
							>
							<span class="tower-deliveries__detail"
								>Version #{{ item.latest.version }} ·
								{{ timeText(item.latest.endedAt ?? item.latest.createdAt) }}
								<template v-if="item.latest.user">
									· {{ item.latest.user }}</template
								></span
							>
						</div>
						<div v-else class="tower-deliveries__detail">Never delivered</div>
						<div v-if="item.latest?.error" class="tower-deliveries__error">
							{{ item.latest.error }}
						</div>
						<div
							v-if="item.latest && item.latest.outcome !== 'succeeded'"
							class="tower-deliveries__detail"
						>
							<template v-if="item.lastSuccess"
								>Last delivered: Version #{{ item.lastSuccess.version }} ·
								{{ timeText(item.lastSuccess.endedAt) }}</template
							>
							<template v-else>Never delivered successfully</template>
						</div>
						<div
							v-if="item.blocked && item.blocked.error !== item.latest?.error"
							class="tower-deliveries__error"
						>
							Would not be sent now: {{ item.blocked.error }}
						</div>
					</li>
				</ul>
			</template>
		</div>

		<footer class="tower-history__footer">
			<router-link
				class="tower-link"
				:to="{ path: '/deliveries', query: { bases: JSON.stringify(bases) } }"
				>All deliveries of this configuration</router-link
			>
		</footer>
	</aside>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, Ref, ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { towerAxios } from 'boot/axios';
import EmptyState from 'components/basic/emptyState.vue';
import {
	DeliveryDestination,
	INTEGRATION,
	isOpen,
	OUTCOME,
	OUTCOME_TEXT,
	timeText,
} from 'components/configuration/delivery';

const props = defineProps<{
	// Values of every base of the configuration
	bases: Record<string, string | null>;
	canRedeliver: boolean;
	// Changes when a version is saved: the list is loaded again
	version: number | undefined;
}>();

const emit = defineEmits(['close']);

const $q = useQuasar();
const POLL_MS = 2000;

const destinations: Ref<Array<DeliveryDestination>> = ref([]);
const configuration: Ref<{ version: number; revision: string } | null> =
	ref(null);
const loading = ref(false);
const loaded = ref(false);
const error = ref(false);
const sending = ref(false);
const confirming = ref(false);
const target: Ref<DeliveryDestination | null> = ref(null);
let timer: ReturnType<typeof setTimeout> | undefined;
let request = 0;

const sendable = computed(() =>
	destinations.value.filter((el) => !el.blocked && el.destinationKey),
);

const confirmTitle = computed(() =>
	target.value
		? `Deliver Version #${configuration.value?.version} again?`
		: `Deliver Version #${configuration.value?.version} to all destinations again?`,
);

const schedule = () => {
	if (timer) {
		clearTimeout(timer);
		timer = undefined;
	}
	// Outcomes follow while deliveries run
	if (destinations.value.some((el) => isOpen(el.latest?.outcome))) {
		timer = setTimeout(load, POLL_MS);
	}
};

const load = async () => {
	const current = ++request;
	loading.value = true;
	error.value = false;
	try {
		const response = await towerAxios.get(
			`/executions/destinations?bases=${encodeURIComponent(JSON.stringify(props.bases))}`,
		);
		if (current !== request) {
			return;
		}
		destinations.value = response.data.destinations ?? [];
		configuration.value = response.data.configuration;
		loaded.value = true;
	} catch (e) {
		if (current === request) {
			error.value = true;
		}
	}
	if (current === request) {
		loading.value = false;
		schedule();
	}
};

const confirm = (item: DeliveryDestination | null) => {
	target.value = item;
	confirming.value = true;
};

const redeliver = async (item: DeliveryDestination | null) => {
	sending.value = true;
	try {
		const response = await towerAxios.post('/executions/redeliver', {
			bases: props.bases,
			...(item ? { destinationKey: item.destinationKey } : {}),
		});
		const count = response.data?.length ?? 0;
		$q.notify({
			color: 'positive',
			position: 'top',
			message: `${count} ${count === 1 ? 'delivery' : 'deliveries'} started`,
		});
	} catch (e: any) {
		$q.notify({
			color: 'negative',
			position: 'top',
			icon: 'sym_o_error',
			message:
				e?.response?.status === 403 || e?.response?.status === 400
					? `Not delivered: ${e.response.data?.message}`
					: 'Error starting the deliveries',
		});
	}
	sending.value = false;
	await load();
};

watch(
	() => [JSON.stringify(props.bases), props.version],
	() => {
		loaded.value = false;
		load();
	},
	{ immediate: true },
);

onBeforeUnmount(() => {
	request++;
	if (timer) {
		clearTimeout(timer);
	}
});
</script>
