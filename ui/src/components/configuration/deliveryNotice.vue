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
	<!-- What saving started; outcomes follow as the deliveries run -->
	<section
		aria-labelledby="tower-delivery-title"
		class="tower-delivery"
		:class="{ 'tower-delivery--warning': problems > 0 }"
		data-testid="delivery-notice"
	>
		<div class="tower-delivery__header">
			<q-icon
				:name="
					problems > 0
						? 'sym_o_warning'
						: open > 0
							? 'sym_o_schedule'
							: 'sym_o_check_circle'
				"
				aria-hidden="true"
				class="tower-delivery__icon"
				size="1.25rem"
			/>
			<div class="tw:flex-1 tw:min-w-0">
				<div id="tower-delivery-title" class="tower-delivery__title">
					{{ version ? `Version #${version} saved` : 'Configuration saved' }}
				</div>
				<div role="status" class="tower-delivery__text">{{ summary }}</div>
			</div>
			<q-btn
				aria-label="Dismiss the delivery summary"
				flat
				icon="sym_o_close"
				padding="xs"
				@click="emit('dismiss')"
			/>
		</div>
		<ul class="tower-delivery__list">
			<li v-for="(item, index) of items" :key="item._id ?? index">
				<span class="tower-delivery__integration">{{
					INTEGRATION[item.integration] ?? item.integration
				}}</span>
				<span v-if="item.destination" class="tower-delivery__destination">{{
					item.destination
				}}</span>
				<span
					:class="`tower-delivery__state--${item.outcome}`"
					class="tower-delivery__state"
					>{{ stateText(item) }}</span
				>
			</li>
		</ul>
		<div class="tower-delivery__text">
			Deliveries run after the save, one after another for each destination.
			Their outcomes are kept in
			<router-link class="tower-link" :to="deliveriesLink"
				>Deliveries</router-link
			>.
		</div>
	</section>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, Ref, ref, watch } from 'vue';
import { towerAxios } from 'boot/axios';
import {
	Delivery,
	INTEGRATION,
	isOpen,
	OUTCOME,
} from 'components/configuration/delivery';

const props = defineProps<{
	version: number | undefined;
	deliveries: Array<Delivery>;
}>();

const emit = defineEmits(['dismiss']);

// How often, and for how long, outcomes are asked for
const POLL_MS = 1500;
const POLL_FOR_MS = 120_000;

const items: Ref<Array<Delivery>> = ref([]);
let timer: ReturnType<typeof setTimeout> | undefined;
let until = 0;

const open = computed(
	() => items.value.filter((el) => isOpen(el.outcome)).length,
);

const problems = computed(
	() =>
		items.value.filter((el) =>
			['failed', 'unknown', 'refused'].includes(el.outcome),
		).length,
);

const deliveriesLink = computed(() => {
	const correlationId = items.value[0]?.correlationId;
	return correlationId
		? { path: '/deliveries', query: { correlationId } }
		: { path: '/deliveries' };
});

const summary = computed(() => {
	const count = (outcome: string) =>
		items.value.filter((el) => el.outcome === outcome).length;
	const parts: Array<string> = [];
	if (open.value > 0) {
		parts.push(
			`${open.value} ${open.value === 1 ? 'delivery' : 'deliveries'} in progress`,
		);
	}
	const outcomes: Array<[string, string]> = [
		['succeeded', 'delivered'],
		['failed', 'failed'],
		['unknown', 'unknown'],
		['refused', 'refused'],
		['skipped', 'skipped'],
	];
	for (const [outcome, text] of outcomes) {
		const n = count(outcome);
		if (n > 0) {
			parts.push(`${n} ${text}`);
		}
	}
	return parts.length > 0 ? `${parts.join(', ')}.` : 'No deliveries.';
});

const stateText = (item: Delivery) =>
	item.error
		? `${OUTCOME[item.outcome]}: ${item.error}`
		: OUTCOME[item.outcome];

/**
 * Outcomes of the deliveries started, until they end
 */
const poll = async () => {
	timer = undefined;
	const correlationId = items.value[0]?.correlationId;
	if (!correlationId || open.value === 0 || Date.now() > until) {
		return;
	}
	try {
		const filter = { where: { correlationId }, limit: 1000 };
		const response = await towerAxios.get(
			`/executions?filter=${encodeURIComponent(JSON.stringify(filter))}`,
		);
		const byId = new Map(
			(response.data as Array<Delivery>).map((el) => [el._id, el]),
		);
		items.value = items.value.map((el) => byId.get(el._id) ?? el);
	} catch (e) {
		// Tried again; the page shows the outcomes too
	}
	if (open.value > 0) {
		timer = setTimeout(poll, POLL_MS);
	}
};

watch(
	() => props.deliveries,
	(deliveries) => {
		items.value = [...deliveries];
		until = Date.now() + POLL_FOR_MS;
		if (timer) {
			clearTimeout(timer);
		}
		timer = setTimeout(poll, POLL_MS);
	},
	{ immediate: true },
);

onBeforeUnmount(() => {
	if (timer) {
		clearTimeout(timer);
	}
});
</script>
