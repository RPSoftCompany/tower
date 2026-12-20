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
		<div class="tower-master-detail">
			<settings-entity-list
				v-show="!narrow || !detail"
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
			<section
				v-show="!narrow || detail"
				ref="panel"
				class="tower-detail"
				aria-label="Provider details"
				tabindex="-1"
			>
				<q-btn
					v-if="narrow"
					class="tw:self-start"
					flat
					no-caps
					icon="sym_o_arrow_back"
					label="All providers"
					@click="detail = false"
				/>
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
						<div class="tw:flex-1 tw:min-w-0">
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
						<div>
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
			</section>
		</div>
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
			:model-value="challenge"
			:persistent="checking"
			aria-labelledby="verify-admin"
			@update:model-value="cancelChallenge"
		>
			<q-card class="tw:w-120 tw:max-w-full">
				<form @submit.prevent="verify">
					<q-card-section>
						<h2 id="verify-admin" class="text-h6">Confirm your identity</h2>
						<p>
							Enter your local administrator password to continue. Your edits
							will stay here.
						</p>
						<password-field
							v-model="password"
							autofocus
							stack-label
							autocomplete="current-password"
							label="Administrator password"
							aria-label="Administrator password"
						/>
						<div v-if="denied" role="alert">
							Verification failed. Check your password and that you signed in as
							a local administrator.
						</div>
					</q-card-section>
					<q-card-actions align="right"
						><q-btn
							flat
							label="Cancel"
							no-caps
							:disable="checking"
							@click="cancelChallenge" /><q-btn
							type="submit"
							class="tw:bg-action"
							flat
							label="Continue"
							no-caps
							:loading="checking"
							:disable="!password"
					/></q-card-actions>
				</form>
			</q-card>
		</q-dialog>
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
import SettingsEntityList from 'components/settings/settingsEntityList.vue';
import SettingsEntityItem from 'components/settings/settingsEntityItem.vue';
import SettingsSection from 'components/settings/settingsSection.vue';
import SavePanel from 'components/basic/savePanel.vue';
import PasswordField from 'components/basic/passwordField.vue';
import ProviderFields from 'components/settings/providerFields.vue';
import {
	providerTypes,
	formOf,
	proposal,
	validate,
	type Form,
	type ProviderType,
	type Registration,
} from 'components/settings/providers';
import {
	providerApi,
	useProviderTest,
} from 'components/settings/useProviderTest';

const $q = useQuasar();
const nav = navigationStore();
const narrow = computed(() => $q.screen.width < 1100);
const { button, result, proof, running, invalidate, stop, reserve, run } =
	useProviderTest();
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
const panel = ref<HTMLElement>();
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
	return (Object.keys(original) as (keyof Form)[]).filter(
		(key) => original[key] !== f[key],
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
		registrations.value = (await towerAxios.get(providerApi)).data.providers;
		loadError.value = false;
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

const challenge = ref(false),
	checking = ref(false),
	denied = ref(false),
	password = ref('');
let resolveChallenge: ((verified: boolean) => void) | undefined;
let retryTest = false;
function cancelChallenge() {
	password.value = '';
	challenge.value = false;
	resolveChallenge?.(false);
	resolveChallenge = undefined;
}
async function verify() {
	if (checking.value || !password.value) return;
	if (retryTest && !reserve()) {
		notify('Allow pop-ups to test authentication.');
		return;
	}
	checking.value = true;
	try {
		const request = towerAxios.post(
			providerApi + '/reauthenticate',
			{ password: password.value },
			{ validateStatus: (s) => s === 200 || s === 401 },
		);
		password.value = '';
		if ((await request).status !== 200) throw new Error();
		resolveChallenge?.(true);
		resolveChallenge = undefined;
		challenge.value = false;
	} catch {
		denied.value = true;
		if (retryTest) stop();
	} finally {
		checking.value = false;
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
		try {
			await submit();
		} catch (error) {
			if (!isAxiosError(error) || error.response?.status !== 403) throw error;
			if (testing) stop();
			retryTest = testing;
			denied.value = false;
			challenge.value = true;
			if (
				!(await new Promise<boolean>((resolve) => {
					resolveChallenge = resolve;
				}))
			)
				return false;
			await submit();
		}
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
	cancelChallenge();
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
