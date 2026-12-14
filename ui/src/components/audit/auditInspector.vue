<!--
  - Copyright RPSoft 2019,2026. All Rights Reserved.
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
	<!--
		One event, read-only. The summary comes from the row; what the request
		contained is loaded when the event is opened, and only shown for it.
	-->
	<div :aria-busy="loading" class="tower-audit-inspector">
		<header class="tower-history__header tower-audit-inspector__header">
			<h3
				:id="titleId"
				ref="title"
				class="tower-panel__title tw:flex-1"
				tabindex="-1"
			>
				Audit event
			</h3>
			<q-btn
				aria-label="Close audit event"
				flat
				icon="sym_o_close"
				padding="xs"
				@click="emit('close')"
			/>
		</header>

		<div class="tower-audit-inspector__body">
			<div class="tower-audit-inspector__summary">
				<span class="tower-audit-inspector__method">
					<audit-method :method="event.method" />
				</span>
				<span class="tower-audit-inspector__entity">{{
					entityText(event.entity)
				}}</span>
				<span class="tower-audit-inspector__outcome">
					<audit-outcome :event="event" inline />
				</span>
			</div>

			<section
				aria-labelledby="tower-audit-information"
				class="tower-audit-inspector__section"
			>
				<h4 id="tower-audit-information" class="tower-audit-inspector__heading">
					Event information
				</h4>
				<dl class="tower-audit-inspector__facts">
					<dt>Timestamp</dt>
					<dd class="tower-audit-inspector__number">
						{{ fullTimeOf(event.date) }}
					</dd>
					<dt>Time zone</dt>
					<dd>{{ zoneAt(event.date) }}</dd>
					<dt>Original UTC timestamp</dt>
					<dd class="tower-audit-inspector__copyable">
						<span class="tower-mono">{{ event.date ?? 'Not recorded' }}</span>
						<copy-button
							v-if="event.date"
							:value="event.date"
							label="Copy original UTC timestamp"
						/>
					</dd>
					<dt>User</dt>
					<dd>
						{{ user.text }}
						<span v-if="user.detail" class="tower-audit-table__secondary">
							· {{ user.detail }}</span
						>
					</dd>
					<dt>Entity</dt>
					<dd class="tower-mono">{{ event.entity || 'Not recorded' }}</dd>
					<dt>HTTP method</dt>
					<dd class="tower-mono">{{ event.method }}</dd>
					<dt>Recorded status</dt>
					<dd class="tower-mono">{{ event.status || 'Not recorded' }}</dd>
					<dt>HTTP status code</dt>
					<dd :class="{ 'tower-mono': event.statusCode !== null }">
						{{ event.statusCode ?? UNKNOWN_CODE }}
					</dd>
					<dt>Event ID</dt>
					<dd class="tower-audit-inspector__copyable">
						<span class="tower-mono">{{ event.id }}</span>
						<copy-button :value="event.id" label="Copy event ID" />
					</dd>
				</dl>
			</section>

			<section
				aria-labelledby="tower-audit-path"
				class="tower-audit-inspector__section"
			>
				<h4 id="tower-audit-path" class="tower-audit-inspector__heading">
					Request path
				</h4>
				<div class="tower-audit-inspector__path">
					<span class="tower-mono">{{ event.url }}</span>
					<copy-button :value="event.url" label="Copy request path" />
				</div>
				<p v-if="detail?.urlRedacted" class="tower-audit-payload__note">
					<q-icon aria-hidden="true" name="sym_o_shield_lock" size="1rem" />
					Credentials have been removed from the path.
				</p>
			</section>

			<section
				aria-label="Request details"
				class="tower-audit-inspector__section"
			>
				<q-tabs
					v-model="tab"
					:aria-label="`Request details of the event`"
					align="left"
					class="tower-tabs"
					dense
					no-caps
				>
					<q-tab
						v-for="part of PARTS"
						:key="part.name"
						:id="`${tabsId}-${part.name}-tab`"
						:aria-controls="`${tabsId}-${part.name}`"
						:label="part.label"
						:name="part.name"
					/>
				</q-tabs>
				<div
					:id="`${tabsId}-${tab}`"
					:aria-labelledby="`${tabsId}-${tab}-tab`"
					class="tower-audit-inspector__panel"
					role="tabpanel"
				>
					<div v-if="loading" class="tower-audit-payload__state" role="status">
						<q-spinner aria-hidden="true" size="1.25rem" />
						<div class="tower-audit-payload__state-title">
							Loading event details
						</div>
					</div>
					<div
						v-else-if="failure"
						class="tower-audit-payload__state tower-audit-payload__state--error"
						role="alert"
					>
						<q-icon aria-hidden="true" name="sym_o_error" size="1.25rem" />
						<div>
							<div class="tower-audit-payload__state-title">
								{{ failureTitle }}
							</div>
							<div class="tower-audit-payload__state-text">
								{{ failureText }}
							</div>
							<q-btn
								v-if="failure !== 404"
								class="tower-btn-secondary tw:mt-2"
								flat
								label="Try again"
								no-caps
								@click="load"
							/>
						</div>
					</div>
					<audit-payload
						v-else-if="detail"
						:key="`${detail.id}-${tab}`"
						:part="tab"
						:payload="detail[tab]"
					/>
				</div>
			</section>
		</div>
	</div>
</template>

<script lang="ts" setup>
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from 'vue';
import { AxiosError } from 'axios';
import { towerAxios } from 'boot/axios';
import CopyButton from 'components/basic/copyButton.vue';
import AuditMethod from 'components/audit/auditMethod.vue';
import AuditOutcome from 'components/audit/auditOutcome.vue';
import AuditPayload from 'components/audit/auditPayload.vue';
import {
	AuditEventDetail,
	AuditEventSummary,
	AuditPart,
	entityText,
	fullTimeOf,
	UNKNOWN_CODE,
	userOf,
	zoneAt,
} from 'components/audit/audit';

const props = defineProps<{
	/** The row of the event */
	event: AuditEventSummary;
}>();

const emit = defineEmits<{ close: [] }>();

const titleId = useId();
const tabsId = `tower-audit-${useId()}`;
const title = ref<HTMLElement | null>(null);

const PARTS: Array<{ name: AuditPart; label: string }> = [
	{ name: 'query', label: 'Query parameters' },
	{ name: 'body', label: 'Request body' },
	{ name: 'error', label: 'Error details' },
];

const user = computed(() => userOf(props.event.user));

const detail = ref<AuditEventDetail | null>(null);
const loading = ref(false);
const failure = ref<number | null>(null);
const tab = ref<AuditPart>('query');

let controller: AbortController | null = null;

const load = async () => {
	controller?.abort();
	controller = new AbortController();

	const id = props.event.id;
	loading.value = true;
	failure.value = null;

	try {
		const response = await towerAxios.get(`/audits/events/${id}`, {
			signal: controller.signal,
		});

		// Only the answer for the event shown now is used
		if (id === props.event.id) {
			detail.value = response.data;
		}
	} catch (e) {
		if (
			id !== props.event.id ||
			(e instanceof AxiosError && e.code === 'ERR_CANCELED')
		) {
			return;
		}

		failure.value = e instanceof AxiosError ? (e.response?.status ?? 0) : 0;
	} finally {
		if (id === props.event.id) {
			loading.value = false;
		}
	}
};

const failureTitle = computed(() =>
	failure.value === 404
		? 'This event is no longer available'
		: 'Event details could not be loaded',
);

const failureText = computed(() => {
	if (failure.value === 404) {
		return 'It may have expired from the audit log.';
	}

	return failure.value === 403
		? 'You may not view audit events.'
		: 'Check your connection and try again.';
});

// Another event: nothing of the previous one stays while this one loads
watch(
	() => props.event.id,
	() => {
		detail.value = null;
		// Failed events open on their error
		tab.value = props.event.status === 'ERROR' ? 'error' : 'query';
		void load();
	},
	{ immediate: true },
);

/** Moves the focus to the heading, when the inspector opens */
const focus = async () => {
	await nextTick();
	title.value?.focus();
};

defineExpose({ focus });

onBeforeUnmount(() => controller?.abort());
</script>
