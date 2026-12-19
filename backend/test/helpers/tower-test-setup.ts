import { waitForBackgroundTasks } from '../../src/helpers/backgroundHelper';

(globalThis as typeof globalThis & {
  __towerWaitForBackgroundTasks?: typeof waitForBackgroundTasks;
}).__towerWaitForBackgroundTasks = waitForBackgroundTasks;
