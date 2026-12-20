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
	<!-- What an external account got at sign-in, and what its sessions grant
	     now. Read-only: Tower decides, this shows it. -->
	<settings-section
		v-if="error || loading || !access"
		icon="sym_o_groups"
		title="External access"
	>
		<empty-state
			v-if="error"
			error
			icon="sym_o_cloud_off"
			title="External memberships and permissions could not be loaded."
		>
			<q-btn
				class="tower-btn-secondary"
				flat
				label="Retry"
				no-caps
				@click="emit('retry')"
			/>
		</empty-state>
		<p v-else class="tower-settings-note" role="status">
			Loading memberships and permissions…
		</p>
	</settings-section>
	<template v-else>
		<settings-section
			v-if="access.provider?.policy || access.latest"
			description="Tower groups resolved by the identity provider at sign-in. They cannot be changed here."
			icon="sym_o_groups"
			title="External group membership"
		>
			<p v-if="!access.latest" class="tower-settings-note">
				Never resolved: this user has not signed in since external group
				membership was turned on.
			</p>
			<template v-else>
				<p class="tower-settings-note">
					Last resolved {{ time(access.latest.at) }}.
					<template v-if="access.latest.memberships.length === 0">
						The lookup succeeded and matched no mapped group.
					</template>
				</p>
				<ul
					v-if="access.latest.memberships.length > 0"
					aria-label="External group membership"
					class="tower-access"
				>
					<li v-for="item in access.latest.memberships" :key="item.mappingId">
						<div class="tower-access__main">
							<div class="tower-action-row__title">
								{{ item.groupName ?? 'Deleted Tower group' }}
							</div>
							<div class="tower-action-row__description">
								From
								<template v-if="item.displayName"
									>{{ item.displayName }},
								</template>
								<span class="tower-mono">{{ item.externalId }}</span>
								<template v-if="access.provider">
									· {{ access.provider.name }}</template
								>
							</div>
							<div
								v-if="stateOf(item).reason"
								class="tower-action-row__description"
							>
								{{ stateOf(item).reason }}
							</div>
						</div>
						<span
							:class="stateOf(item).effective ? 'tower-status--success' : ''"
							class="tower-status"
							>{{ stateOf(item).effective ? 'Effective' : 'Inactive' }}</span
						>
					</li>
				</ul>
			</template>
			<p class="tower-settings-note">
				This is the last successful sign-in, not every open session. A failed
				sign-in does not change it: look for failures in
				<router-link :to="{ name: 'Logs' }" class="tower-link"
					>Audit</router-link
				>.
			</p>
		</settings-section>

		<settings-section
			description="Each open session keeps the external groups verified at its sign-in. Current mappings, groups and permissions apply to them."
			icon="sym_o_shield"
			title="Effective permissions by session"
		>
			<p v-if="access.sessions.length === 0" class="tower-settings-note">
				No open sessions. Permissions are decided at the next sign-in.
			</p>
			<ul v-else aria-label="Open sessions" class="tower-access">
				<li v-for="(session, index) in access.sessions" :key="index">
					<div class="tower-access__main">
						<div class="tower-action-row__title">
							Signed in {{ time(session.signedInAt) }}
						</div>
						<div class="tower-action-row__description">
							<template v-if="access.provider"
								>{{ access.provider.name }} · </template
							>ends {{ time(session.expiresAt) }}
						</div>
						<div class="tower-access__groups">
							{{ groupsText(session) }}
						</div>
						<div v-if="session.permissions.length === 0">
							No permissions: this session can only sign out.
						</div>
						<details v-else class="tower-access__permissions">
							<summary>
								{{ session.permissions.length }}
								{{
									session.permissions.length === 1
										? 'permission'
										: 'permissions'
								}}{{
									session.permissions.includes('admin')
										? ', including Administrator'
										: ''
								}}
							</summary>
							<ul>
								<li v-for="item in permissionsOf(session)" :key="item.name">
									{{ item.label }}
									<span v-if="item.known" class="tower-mono">{{
										item.name
									}}</span>
								</li>
							</ul>
						</details>
					</div>
				</li>
			</ul>
		</settings-section>
	</template>
</template>

<script lang="ts" setup>
import EmptyState from 'components/basic/emptyState.vue';
import SettingsSection from './settingsSection.vue';
import { describePermission } from 'pages/settings/types/permissions';
import type {
	ExternalMembership,
	SessionAccess,
	UserAccess,
} from './useUserAccess';

const { access, manual } = defineProps<{
	access: UserAccess | null;
	loading: boolean;
	error: boolean;
	// The groups assigned in Tower, as saved
	manual: string[];
}>();
const emit = defineEmits<{ retry: [] }>();

const time = (value: string) => new Date(value).toLocaleString();

const reasons: Record<ExternalMembership['status'], string> = {
	current: '',
	mappingRemoved: 'The mapping was removed.',
	mappingChanged: 'The mapping was changed since.',
	groupDeleted: 'The Tower group was deleted.',
};
// Effective only where Tower says that an open session has it
const stateOf = (item: ExternalMembership) => {
	const reason = !access?.provider
		? 'The provider was deleted.'
		: !access.provider.enabled
			? 'The provider is disabled.'
			: !access.provider.policy
				? 'External group membership is turned off for this provider.'
				: reasons[item.status];
	const effective =
		!reason &&
		access!.sessions.some((el) => el.external.includes(item.groupName ?? ''));
	return {
		effective,
		reason: reason || (effective ? '' : 'No open session has this membership.'),
	};
};

const groupsText = (session: SessionAccess) =>
	session.groups.length === 0
		? 'No groups apply.'
		: 'Groups: ' +
			session.groups
				.map((name) => {
					const external = session.external.includes(name);
					const assigned =
						manual.includes(name) &&
						access?.provider?.policy !== 'externalOnly';
					return `${name} (${external ? (assigned ? 'external and assigned' : 'external') : 'assigned'})`;
				})
				.join(', ');

const permissionsOf = (session: SessionAccess) =>
	session.permissions
		.map(describePermission)
		.sort((a, b) => a.label.localeCompare(b.label));
</script>

<style lang="scss" scoped>
.tower-access {
	margin: 0.5rem 0 0;
	padding: 0;
	list-style: none;

	> li {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.75rem;
		align-items: flex-start;
		padding: 0.75rem 0;
		border-top: 1px solid var(--tower-border);
	}
}

.tower-access__main {
	flex: 1 1 14rem;
	min-width: 0;
	overflow-wrap: anywhere;
}

.tower-access__groups {
	margin-top: 0.25rem;
}

.tower-access .tower-status:not(.tower-status--success) {
	background-color: var(--tower-surface-subtle);
	color: var(--tower-text-secondary);
}

.tower-access__permissions {
	margin-top: 0.25rem;

	summary {
		// The reset removes the marker that shows it opens
		display: list-item;
		width: fit-content;
		list-style: disclosure-closed inside;
		border-radius: var(--tower-radius-label);
		cursor: pointer;

		&:focus-visible {
			outline: 2px solid var(--tower-focus);
		}
	}

	&[open] summary {
		list-style-type: disclosure-open;
	}

	ul {
		margin: 0.25rem 0 0;
		padding-left: 1.25rem;
	}

	.tower-mono {
		margin-left: 0.25rem;
		color: var(--tower-text-secondary);
	}
}
</style>
