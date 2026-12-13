/*
 * Copyright RPSoft 2019,2023. All Rights Reserved.
 * This file is part of RPSoft Tower.
 *
 * Tower is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation; either version 3 of the License, or
 * (at your option) any later version.
 *
 * Tower is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with Tower. If not, see http:www.gnu.org/licenses/gpl-3.0.html.
 */
export type DeliveryOutcome =
	| 'pending'
	| 'running'
	| 'succeeded'
	| 'failed'
	| 'unknown'
	| 'skipped'
	| 'refused';

/**
 * A delivery of a configuration to one destination, as the backend records
 * it: never with values of variables or credentials.
 */
export interface Delivery {
	_id?: string;
	correlationId?: string;
	trigger?: 'configuration' | 'constantVariables' | 'redelivery';
	integration: string;
	connectionId?: string;
	definition?: number;
	destination?: string;
	destinationKey?: string;
	sequence?: number;
	configurationId?: string;
	version?: number;
	revision?: string;
	bases?: Record<string, string | null>;
	user?: string;
	outcome: DeliveryOutcome;
	error?: string;
	createdAt?: string;
	startedAt?: string;
	endedAt?: string;
}

/**
 * A destination of a configuration, as its definitions match it now
 */
export interface DeliveryDestination {
	integration: string;
	connectionId: string;
	definition: number;
	destination: string;
	destinationKey?: string;
	// Why a delivery now would not run
	blocked?: { outcome: DeliveryOutcome; error?: string };
	latest: Delivery | null;
	lastSuccess: Delivery | null;
}

export const INTEGRATION: Record<string, string> = {
	KubernetesConnection: 'Kubernetes',
	SCP: 'SCP',
	Hook: 'Hook',
};

export const OUTCOME: Record<DeliveryOutcome, string> = {
	pending: 'Waiting',
	running: 'Sending',
	succeeded: 'Delivered',
	failed: 'Failed',
	unknown: 'Unknown',
	skipped: 'Skipped',
	refused: 'Refused',
};

// What each outcome means, for its tooltip and for screen readers
export const OUTCOME_TEXT: Record<DeliveryOutcome, string> = {
	pending: 'Waits for earlier deliveries to the same destination.',
	running: 'Being sent.',
	succeeded:
		'The destination accepted it. It may have changed since, outside Tower.',
	failed: 'Not delivered.',
	unknown:
		'Sent, but no answer arrived. The destination may or may not have it.',
	skipped:
		'Not sent: the definition no longer applies, or its connection is disabled.',
	refused:
		'Not sent: the user who started it may no longer deliver this configuration.',
};

export const TRIGGER: Record<string, string> = {
	configuration: 'Configuration saved',
	constantVariables: 'Constant variables saved',
	redelivery: 'Delivered again',
};

export const isOpen = (outcome?: DeliveryOutcome) =>
	outcome === 'pending' || outcome === 'running';

// Base values of a configuration, in the order of the bases
export const configurationText = (
	bases: Record<string, string | null> | undefined,
	order: Array<{ name: string }>,
) =>
	order
		.map((base) => bases?.[base.name])
		.filter((value) => value)
		.join(' › ');

export const timeText = (value?: string) =>
	value
		? new Date(value).toLocaleString(undefined, {
				dateStyle: 'medium',
				timeStyle: 'medium',
			})
		: '';
