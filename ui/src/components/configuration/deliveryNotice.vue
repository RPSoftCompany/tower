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
	<!-- What saving started: deliveries run after the save, so only failures
	     known before sending are final here -->
	<section
		aria-labelledby="tower-delivery-title"
		class="tower-delivery"
		:class="{ 'tower-delivery--warning': failed > 0 }"
		data-testid="delivery-notice"
	>
		<div class="tower-delivery__header">
			<q-icon
				:name="failed > 0 ? 'sym_o_warning' : 'sym_o_check_circle'"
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
			<li v-for="(item, index) of deliveries" :key="index">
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
			Deliveries run after the save. Their results are recorded in the audit
			log<template v-if="admin">
				(<router-link class="tower-link" to="/settings/logs"
					>Settings › Logs</router-link
				>)</template
			>.
		</div>
	</section>
</template>

<script lang="ts" setup>
import { computed } from 'vue';
import { Delivery } from 'components/configuration/delivery';

const props = defineProps<{
	version: number | undefined;
	deliveries: Array<Delivery>;
	admin: boolean;
}>();

const emit = defineEmits(['dismiss']);

const INTEGRATION: Record<string, string> = {
	KubernetesConnection: 'Kubernetes',
	SCP: 'SCP',
};

const failed = computed(
	() => props.deliveries.filter((el) => el.outcome === 'failed').length,
);

const summary = computed(() => {
	const started = props.deliveries.filter(
		(el) => el.outcome === 'pending',
	).length;
	const parts = [
		`${started} ${started === 1 ? 'delivery' : 'deliveries'} started`,
	];
	if (failed.value > 0) {
		parts.push(`${failed.value} not sent`);
	}
	const skipped = props.deliveries.length - started - failed.value;
	if (skipped > 0) {
		parts.push(`${skipped} skipped`);
	}
	return `${parts.join(', ')}.`;
});

const stateText = (item: Delivery) => {
	if (item.outcome === 'failed') {
		return item.error ? `Not sent: ${item.error}` : 'Not sent';
	}
	if (item.outcome === 'skipped') {
		return item.error ? `Skipped: ${item.error}` : 'Skipped';
	}
	return 'Started';
};
</script>
