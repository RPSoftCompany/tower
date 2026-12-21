<template>
	<div class="auth-page">
		<header class="tw:flex tw:flex-wrap tw:items-center tw:gap-2">
			<div class="tw:flex-1">
				<h2 class="tower-entity-header__name">Authentication</h2>
				<p class="tower-page-description">
					Manage sign-in methods and identity providers.
				</p>
			</div>
			<q-btn
				class="tw:bg-action"
				label="Add provider"
				flat
				no-caps
				icon="sym_o_add"
				:disable="busy || loading || loadError"
				@click="choose = true"
			/>
		</header>
		<settings-master-detail
			ref="masterDetail"
			v-model:open="detail"
			:dirty="dirty"
			:discard="discard"
			:has="canShow"
			:ready="loaded"
			:selected="selected?.id ?? 'local'"
			back-label="All providers"
			detail-label="Provider details"
			missing-text="This provider does not exist, or cannot be shown."
			@select="select"
		>
			<template #list>
				<settings-entity-list
					v-model:search="search"
					:count-text="count"
					:loading="loading"
					:error="loadError"
					:shown="visible.length"
					:total="rows.length"
					title="Providers"
					search-label="Find provider"
					empty-title="No providers"
					@retry="load()"
				>
					<settings-entity-item
						v-for="row in visible"
						:key="row.id"
						:active="row.id === (selected?.id ?? 'local')"
						:name="row.name"
						:icon="row.icon"
						:meta="row.type"
						@select="select(row.id)"
					>
						<span v-if="row.status" class="provider-status">{{
							row.status
						}}</span>
					</settings-entity-item>
				</settings-entity-list>
			</template>
			<div v-if="!selected || !form" class="tower-scp">
				<header class="tower-entity-header">
					<span class="tower-entity-header__avatar"
						><q-icon name="sym_o_shield_person" size="1.5rem"
					/></span>
					<div>
						<h2 class="tower-entity-header__name">Local authentication</h2>
						<div class="tower-entity-header__meta">Built-in · Enabled</div>
					</div>
				</header>
				<settings-section
					title="Local administrator"
					description="The built-in local administrator can sign in independently of external identity providers. This sign-in method cannot be disabled or removed here."
				/>
			</div>
			<div v-else :key="selected.id" class="tower-scp">
				<header class="tower-entity-header">
					<span class="tower-entity-header__avatar"
						><q-icon :name="providerTypes[selected.type].icon" size="1.5rem"
					/></span>
					<div class="tower-flow-text">
						<h2 class="tower-entity-header__name">
							{{
								selected.revision
									? selected.configuration.name
									: form.name || 'New provider'
							}}
						</h2>
						<div class="tower-entity-header__meta">
							{{ providerTypes[selected.type].label }} ·
							{{ statusOf(selected) }}
						</div>
					</div>
					<q-btn
						v-if="selected.revision"
						flat
						round
						icon="sym_o_delete"
						aria-label="Delete provider"
						:disable="busy || dirty || running || conflict"
						@click="deleting = true"
						><q-tooltip>Delete provider</q-tooltip></q-btn
					>
				</header>
				<div v-if="conflict" class="tower-conflict" role="alert">
					<strong>The saved provider changed while you were editing.</strong>
					Your edits are still here. Review them before loading the latest
					settings.
					<q-btn
						flat
						no-caps
						label="Discard edits and reload"
						@click="load(selected.id)"
					/>
				</div>
				<div :inert="busy" class="tower-detail__sections">
					<provider-fields
						:key="generation"
						v-model="form"
						:p="selected"
						:problem="validation || testProblem"
						:registry="registry"
						:busy="busy || running || conflict"
						@remove="removeMapping"
					/>
				</div>
				<settings-section title="Authentication test">
					<div role="status" aria-live="polite">
						<strong
							><q-icon
								:name="result.icon"
								:class="result.color"
								size="1.25rem"
							/>
							{{ result.title }}</strong
						>
						<div class="tower-entity-header__meta">{{ result.text }}</div>
					</div>
					<div class="tower-provider-test__actions">
						<q-btn
							ref="button"
							class="tower-btn-secondary"
							flat
							no-caps
							icon="sym_o_login"
							label="Test authentication"
							:disable="busy || running || !!testProblem || conflict"
							@click="perform('test')"
						/>
						<q-btn
							v-if="running && !busy"
							flat
							no-caps
							label="Cancel test"
							@click="stop()"
						/>
					</div>
					<div v-if="testProblem" class="tower-entity-header__meta">
						{{ testProblem }}
					</div>
				</settings-section>
				<save-panel
					v-if="dirty || saving"
					class="tower-connection__save"
					:inert="busy"
					:save-enabled="dirty && !busy"
					:loading="saving"
					:blocked-text="blocked"
					:context="form.name"
					discardable
					@discard="discard"
					@save-clicked="perform('save')"
				/>
			</div>
		</settings-master-detail>
		<q-dialog v-model="choose" aria-labelledby="add-provider">
			<q-card class="tw:w-120 tw:max-w-full">
				<q-card-section
					><h2 id="add-provider" class="text-h6">
						Add provider
					</h2></q-card-section
				>
				<q-list>
					<q-item
						v-for="(option, type) in providerTypes"
						:key="type"
						v-close-popup
						clickable
						tag="button"
						class="tw:w-full tw:text-left"
						@click="add(type)"
					>
						<q-item-section avatar
							><q-icon :name="option.icon"
						/></q-item-section>
						<q-item-section
							><q-item-label>{{ option.label }}</q-item-label
							><q-item-label caption>{{
								option.description
							}}</q-item-label></q-item-section
						>
					</q-item>
				</q-list>
				<q-card-actions align="right"
					><q-btn v-close-popup flat label="Cancel" no-caps
				/></q-card-actions>
			</q-card>
		</q-dialog>
		<q-dialog v-model="deleting" aria-labelledby="remove-provider">
			<q-card class="tw:w-120 tw:max-w-full">
				<q-card-section
					><h2 id="remove-provider" class="text-h6">
						Delete {{ selected?.configuration.name }}?
					</h2>
					Users will be signed out of this provider. Adding it again creates a
					new identity registration.</q-card-section
				>
				<q-card-actions align="right"
					><q-btn v-close-popup flat label="Cancel" no-caps /><q-btn
						v-close-popup
						flat
						class="tower-btn-destructive"
						label="Delete provider"
						no-caps
						@click="perform('delete')"
				/></q-card-actions>
			</q-card>
		</q-dialog>
		<q-dialog
			:model-value="!!ending"
			aria-labelledby="end-sessions"
			@update:model-value="answer(false)"
		>
			<q-card class="tw:w-120 tw:max-w-full">
				<q-card-section>
					<h2 id="end-sessions" class="text-h6">Save and end sessions?</h2>
					<p>
						Everyone signed in through {{ selected?.configuration.name }} is
						signed out{{ ending?.off ? '.' : ' and has to sign in again.' }}
					</p>
					<p v-if="ending?.text">{{ ending.text }}</p>
				</q-card-section>
				<q-card-actions align="right"
					><q-btn flat label="Cancel" no-caps @click="answer(false)" /><q-btn
						class="tower-btn-destructive"
						flat
						label="Save and end sessions"
						no-caps
						@click="answer(true)"
				/></q-card-actions>
			</q-card>
		</q-dialog>
		<reauthentication-dialog ref="identity" />
	</div>
</template>
<script setup lang="ts">
import {
	computed,
	ref,
	watch,
	nextTick,
	onMounted,
	onBeforeUnmount,
	markRaw,
} from 'vue';
import { useQuasar } from 'quasar';
import { isAxiosError } from 'axios';
import { towerAxios } from 'boot/axios';
import { navigationStore } from 'stores/navigation';
import SettingsMasterDetail from 'components/settings/settingsMasterDetail.vue';
import SettingsEntityList from 'components/settings/settingsEntityList.vue';
import SettingsEntityItem from 'components/settings/settingsEntityItem.vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import SavePanel from 'components/basic/savePanel.vue';
import ReauthenticationDialog from 'components/settings/reauthenticationDialog.vue';
import { useMappings, type Mapping } from 'components/settings/useMappings';
import ProviderFields from 'components/settings/providerFields.vue';
import {
	providerTypes,
	formOf,
	membershipOf,
	proposal,
	providerApi,
	validate,
	type Form,
	type ProviderType,
	type Registration,
} from 'components/settings/providers';
import { useProviderTest } from 'components/settings/useProviderTest';

const $q = useQuasar();
const nav = navigationStore();
const {
	button,
	result: outcome,
	proof,
	running,
	invalidate,
	stop,
	reserve,
	run,
} = useProviderTest();
const registry = useMappings();
const identity = ref<InstanceType<typeof ReauthenticationDialog>>();
const detail = ref(false),
	choose = ref(false),
	deleting = ref(false);
const search = ref(''),
	loading = ref(false),
	loadError = ref(false);
const busy = ref(false),
	saving = ref(false),
	conflict = ref(false);
const generation = ref(0);
// The detail of the list and detail layout, which scrolls and takes the focus
const masterDetail = ref<InstanceType<typeof SettingsMasterDetail>>();
const panel = computed(() => masterDetail.value?.detail ?? undefined);
// Loaded once, so that a provider of the address can be found
const loaded = ref(false);
const canShow = (id: string) =>
	id === 'local' || registrations.value.some((p) => p.id === id);
const registrations = ref<Registration[]>([]);
const selected = ref<Registration>();
const form = ref<Form>();
const statusOf = (p: Registration) =>
	!p.revision ? 'Unsaved' : p.enabled ? 'Enabled' : 'Disabled';
const rows = computed(() => {
	const list = [...registrations.value];
	if (selected.value && !selected.value.revision) list.unshift(selected.value);
	return [
		{
			id: 'local',
			name: 'Local authentication',
			type: 'Built-in · Enabled',
			icon: 'sym_o_shield_person',
			status: '',
		},
		...list.map((p) => ({
			id: p.id,
			name: p.revision
				? p.configuration.name
				: form.value?.name || 'New provider',
			type: providerTypes[p.type].label,
			icon: providerTypes[p.type].icon,
			status: statusOf(p),
		})),
	];
});
const visible = computed(() =>
	rows.value.filter((row) =>
		(row.name + ' ' + row.type)
			.toLowerCase()
			.includes(search.value.trim().toLowerCase()),
	),
);
const count = computed(() =>
	search.value
		? visible.value.length + ' of ' + rows.value.length
		: rows.value.length +
			' sign-in ' +
			(rows.value.length === 1 ? 'method' : 'methods'),
);
const changes = computed(() => {
	const f = form.value,
		p = selected.value;
	if (!p || !f) return [];
	const original = formOf(p);
	// How groups are resolved matters only where they are
	const unused =
		original.membership || f.membership
			? []
			: ['source', 'policy', 'claim', 'scope'];
	return (Object.keys(original) as (keyof Form)[]).filter(
		(key) => original[key] !== f[key] && !unused.includes(key),
	);
});
const dirty = computed(
	() =>
		!!selected.value && (!selected.value.revision || changes.value.length > 0),
);
const validation = computed(() =>
	form.value && selected.value
		? validate(selected.value, form.value, false)
		: '',
);
const testProblem = computed(() =>
	form.value && selected.value
		? validate(selected.value, form.value, true)
		: '',
);
const requiresTest = computed(
	() =>
		form.value?.enabled &&
		(!selected.value?.enabled ||
			changes.value.some((k) => k !== 'enabled' && k !== 'name')),
);
// A successful test proves only what it did. Without mappings Microsoft Graph
// is not asked, and a test of a changed provider is not valid anymore.
const result = computed(() => {
	const state = outcome.value;
	const p = selected.value,
		f = form.value;
	if (!p || !f || !membershipOf(p.type, f)) return state;
	if (state.title === 'Authentication test failed')
		return {
			...state,
			text: 'Check your credentials, redirect URI, the groups the provider returns and the consent it needs, then try again. Saved settings are unchanged.',
		};
	if (!proof.value) return state;
	const known =
		!registry.error.value &&
		(!p.revision ||
			registry.providers.value.find((el) => el.id === p.id)?.revision ===
				p.revision);
	const mapped = registry.mappings.value.some((el) => el.providerId === p.id);
	if (f.source === 'graph' && !(known && mapped))
		return {
			title: 'Authentication successful, groups not checked',
			text: known
				? 'Sign-in works. Microsoft Graph was not contacted, because no external groups are mapped. Add mappings in Groups, then test again.'
				: 'Sign-in works. The mappings could not be loaded, so it is not known whether Microsoft Graph was asked.',
			icon: 'sym_o_info',
			color: 'text-warning',
		};
	return {
		...state,
		text: mapped
			? 'Sign-in and the group lookup were verified. The account you used may still match no mapped group. Testing did not save changes.'
			: 'Sign-in and the group lookup were verified, but no external groups are mapped yet. Testing did not save changes.',
	};
});
const blocked = computed(() => {
	if (conflict.value) return 'Load the latest settings before saving.';
	if (running.value) return 'Complete or cancel the authentication test.';
	if (validation.value) return validation.value;
	return requiresTest.value && !proof.value
		? 'Test authentication successfully before saving these settings.'
		: '';
});
watch(
	() => {
		if (!form.value) return;
		const f = form.value;
		return [
			f.clientId,
			f.issuer,
			f.tenantId,
			f.allowed,
			f.usernameClaim,
			f.algorithm,
			f.clientSecret,
			f.transactionSecret,
			JSON.stringify(selected.value && membershipOf(selected.value.type, f)),
		];
	},
	(now, old) => {
		if (now?.some((v, i) => old?.[i] !== v)) invalidate();
	},
	{ flush: 'sync' },
);
watch(
	dirty,
	(changed) => (changed ? nav.preventNavigation() : nav.allowNavigation()),
	{ flush: 'sync' },
);

const notify = (message: string) =>
	$q.notify({ message, position: 'top', color: 'negative' });
function open(p?: Registration, focus = true) {
	stop();
	selected.value = p;
	form.value = p ? formOf(p) : undefined;
	generation.value++;
	conflict.value = false;
	detail.value = focus;
	if (focus)
		void nextTick(() => {
			panel.value?.scrollTo(0, 0);
			panel.value?.focus();
		});
}
async function load(id?: string) {
	loading.value = true;
	try {
		void registry.load();
		registrations.value = (await towerAxios.get(providerApi)).data.providers;
		loadError.value = false;
		loaded.value = true;
		open(
			registrations.value.find((p) => p.id === id),
			!!id,
		);
	} catch {
		loadError.value = true;
		notify('Could not load providers. Try again.');
	} finally {
		loading.value = false;
	}
}
function select(id: string) {
	if (busy.value || loading.value) return;
	if (id === (selected.value?.id ?? 'local')) {
		detail.value = true;
		return;
	}
	const p = registrations.value.find((item) => item.id === id);
	nav.guard(p?.configuration.name ?? 'Local authentication', () => open(p));
}
function discard() {
	if (conflict.value) return load(selected.value?.id);
	open(selected.value?.revision ? selected.value : undefined);
}
function add(type: ProviderType) {
	nav.guard(providerTypes[type].label, async () => {
		open();
		loading.value = true;
		try {
			const { data } = await towerAxios.get(providerApi + '/new');
			search.value = '';
			open({
				...data,
				type,
				revision: 0,
				enabled: false,
				clientId: '',
				issuer: '',
				configuration: {
					name: providerTypes[type].label,
					clientSecretConfigured: false,
					transactionSecretConfigured: false,
				},
			});
		} catch {
			notify('Could not generate the registration. Try again.');
		} finally {
			loading.value = false;
		}
	});
}

// Sessions exist only for an enabled provider; its name does not affect them
const ending = ref<{ text: string; off: boolean }>();
let settle: ((confirmed: boolean) => void) | undefined;
function answer(confirmed: boolean) {
	ending.value = undefined;
	settle?.(confirmed);
	settle = undefined;
}
async function confirmEnding(p: Registration, f: Form) {
	if (!p.enabled || !changes.value.some((key) => key !== 'name')) return true;
	const before = p.configuration.membership?.policy;
	const after = membershipOf(p.type, f)?.policy;
	ending.value = {
		off: !f.enabled,
		text:
			before === after
				? ''
				: after === 'externalOnly'
					? 'From then on only external groups grant permissions. Groups assigned in Tower stay assigned but grant nothing.'
					: after === 'combined'
						? 'From then on external groups and groups assigned in Tower both grant permissions.'
						: 'From then on external groups grant nothing, and the groups assigned in Tower decide the permissions.',
	};
	return new Promise<boolean>((resolve) => {
		settle = resolve;
	});
}
async function removeMapping(mapping: Mapping) {
	const p = selected.value;
	if (!p || busy.value || running.value || conflict.value) return;
	busy.value = true;
	try {
		await identity.value!.run(async () => {
			const { data } = await towerAxios.post(
				`${providerApi}/${p.id}/removeMapping`,
				{ revision: p.revision, mappingId: mapping.id },
			);
			// The editor keeps its unsaved fields, on top of the new revision
			const { revision } = data;
			registrations.value = registrations.value.map((row) =>
				row.id === p.id ? { ...row, revision } : row,
			);
			selected.value = { ...p, revision };
			invalidate();
			$q.notify({ message: 'Mapping removed', position: 'top' });
		});
	} catch (error) {
		if (isAxiosError(error) && error.response?.status === 409) {
			conflict.value = true;
			invalidate();
			panel.value?.scrollTo(0, 0);
		} else notify('Could not remove the mapping. Try again.');
	} finally {
		busy.value = false;
		void registry.load();
	}
}
type Action = 'test' | 'save' | 'delete';
async function perform(action: Action): Promise<boolean> {
	const p = selected.value,
		f = form.value;
	if (
		!p ||
		!f ||
		busy.value ||
		running.value ||
		conflict.value ||
		(action === 'save' && blocked.value)
	)
		return false;
	const testing = action === 'test';
	if (action === 'save' && !(await confirmEnding(p, f))) return false;
	if (testing && !reserve()) {
		notify('Allow pop-ups to test authentication.');
		return false;
	}
	busy.value = true;
	saving.value = action === 'save';
	const submit = async () => {
		const body = proposal(p, f);
		if (testing) {
			await run(p.id, body);
			return;
		}
		const { data } = await towerAxios.post(
			providerApi + '/' + p.id + '/' + action,
			action === 'delete'
				? { revision: p.revision }
				: { ...body, testId: proof.value },
		);
		const index = registrations.value.findIndex((row) => row.id === p.id);
		if (action === 'delete') {
			registrations.value.splice(index, 1);
			open();
		} else {
			if (index === -1) registrations.value.push(data);
			else registrations.value[index] = data;
			open(data);
		}
		$q.notify({
			message: action === 'delete' ? 'Provider deleted' : 'Provider saved',
			position: 'top',
		});
	};
	try {
		const done = await identity.value!.run(
			submit,
			testing
				? {
						before: () => {
							if (reserve()) return true;
							notify('Allow pop-ups to test authentication.');
							return false;
						},
						refused: () => stop(),
					}
				: {},
		);
		if (!done) return false;
		if (!testing) void registry.load();
		return true;
	} catch (error) {
		if (testing) stop();
		const status = isAxiosError(error) ? error.response?.status : 0;
		if (status === 409) {
			conflict.value = true;
			invalidate();
			panel.value?.scrollTo(0, 0);
		} else if (status === 422) {
			stop('invalidated');
			notify('Test these settings again.');
		} else if (status === 400)
			notify(
				'Check the registration, credentials and deployment trust settings. No changes were saved.',
			);
		else
			notify(
				'Tower could not confirm the operation. Check the connection and reload before retrying.',
			);
		return false;
	} finally {
		busy.value = false;
		saving.value = false;
	}
}
const editor = markRaw({
	label: () => form.value?.name || 'this provider',
	canSave: () => !blocked.value && !busy.value,
	save: () => perform('save'),
});
onMounted(() => {
	nav.registerEditor(editor);
	void load();
});
onBeforeUnmount(() => {
	answer(false);
	nav.unregisterEditor(editor);
	nav.allowNavigation();
});
</script>

<style scoped lang="scss">
.auth-page {
	height: 100%;
	min-height: 0;
	display: flex;
	flex-direction: column;
	gap: 1rem;
}
.tower-master-detail {
	flex: 1;
	height: auto;
}
.tower-entity-list {
	flex: 0 0 16rem;
}
.provider-status {
	font-size: 0.75rem;
	color: var(--tower-text-secondary);
}
.tower-scp {
	overflow-wrap: anywhere;
}
.tower-scp > * {
	flex-shrink: 0;
}
.tower-connection__save {
	z-index: 1;
}
:deep(.q-field),
:deep(.q-field__control-container) {
	min-width: 0;
}
:deep(.q-field__bottom) {
	position: static;
	transform: none;
	padding-top: 0.4rem;
}
:deep(.q-field--with-bottom) {
	padding-bottom: 0;
}
@media (max-width: 1099px) {
	.tower-entity-list {
		flex: 1;
	}
}
</style>
