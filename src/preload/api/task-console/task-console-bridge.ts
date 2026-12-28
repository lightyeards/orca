import { ipcRenderer } from 'electron'
import type { TaskConsolePreloadApi } from './task-console-api'

export const taskConsoleApi: TaskConsolePreloadApi = {
  readPlanArtifact: (input) => ipcRenderer.invoke('taskConsole:readPlanArtifact', input),
  findPlannedTask: (args) => ipcRenderer.invoke('taskConsole:findPlannedTask', args),
  getWorkflow: (input) => ipcRenderer.invoke('taskConsole:getWorkflow', input),
  saveWorkflow: (input) => ipcRenderer.invoke('taskConsole:saveWorkflow', input),
  getRoutingConfig: () => ipcRenderer.invoke('taskConsole:getRoutingConfig'),
  saveRoutingConfig: (patch) => ipcRenderer.invoke('taskConsole:saveRoutingConfig', patch),
  getGlobalPrompt: () => ipcRenderer.invoke('taskConsole:getGlobalPrompt'),
  saveGlobalPrompt: (args) => ipcRenderer.invoke('taskConsole:saveGlobalPrompt', args),
  resolvePromptLayers: (args) => ipcRenderer.invoke('taskConsole:resolvePromptLayers', args),
  readAvatar: (reference) => ipcRenderer.invoke('taskConsole:readAvatar', reference),
  listCCSwitchProviders: (agent) => ipcRenderer.invoke('taskConsole:listCCSwitchProviders', agent),
  listCCSwitchEndpointGroups: () => ipcRenderer.invoke('taskConsole:listCCSwitchEndpointGroups'),
  listCCSwitchCatalogModels: (providerId) =>
    ipcRenderer.invoke('taskConsole:listCCSwitchCatalogModels', providerId),
  listPlanProfiles: () => ipcRenderer.invoke('taskConsole:listPlanProfiles'),
  listProfiles: () => ipcRenderer.invoke('taskConsole:listProfiles'),
  createProfile: (input) => ipcRenderer.invoke('taskConsole:createProfile', input),
  updateProfile: (args) => ipcRenderer.invoke('taskConsole:updateProfile', args),
  deleteProfile: (args) => ipcRenderer.invoke('taskConsole:deleteProfile', args),
  bindSessionEnv: (args) => ipcRenderer.invoke('taskConsole:bindSessionEnv', args),
  getSessionCCSwitchProvider: (sessionId) =>
    ipcRenderer.invoke('taskConsole:getSessionCCSwitchProvider', sessionId),
  listGroups: (args) => ipcRenderer.invoke('taskConsole:listGroups', args),
  getGroupDetail: (args) => ipcRenderer.invoke('taskConsole:getGroupDetail', args),
  refreshTokenHistory: (args) => ipcRenderer.invoke('taskConsole:refreshTokenHistory', args),
  readLiveTokens: (sessionIds) => ipcRenderer.invoke('taskConsole:readLiveTokens', sessionIds),
  createGroup: (input) => ipcRenderer.invoke('taskConsole:createGroup', input),
  updateGroup: (args) => ipcRenderer.invoke('taskConsole:updateGroup', args),
  deleteGroup: (args) => ipcRenderer.invoke('taskConsole:deleteGroup', args),
  createTask: (input) => ipcRenderer.invoke('taskConsole:createTask', input),
  updateTask: (args) => ipcRenderer.invoke('taskConsole:updateTask', args),
  recoverTask: (input) => ipcRenderer.invoke('taskConsole:recoverTask', input),
  deleteArchivedTask: (args) => ipcRenderer.invoke('taskConsole:deleteArchivedTask', args),
  setTaskArchived: (args) => ipcRenderer.invoke('taskConsole:setTaskArchived', args),
  appendMessage: (input) => ipcRenderer.invoke('taskConsole:appendMessage', input),
  saveAttachment: (input) => ipcRenderer.invoke('taskConsole:saveAttachment', input),
  prepareMerge: (input) => ipcRenderer.invoke('taskConsole:prepareMerge', input),
  readReviewMaterials: (input) => ipcRenderer.invoke('taskConsole:readReviewMaterials', input),
  inspectProjectEnv: (input) => ipcRenderer.invoke('taskConsole:inspectProjectEnv', input),
  setupGitEnv: (input) => ipcRenderer.invoke('taskConsole:setupGitEnv', input),
  captureAiGitInitSnapshot: (input) =>
    ipcRenderer.invoke('taskConsole:captureAiGitInitSnapshot', input),
  inspectAiGitInitRollback: (input) =>
    ipcRenderer.invoke('taskConsole:inspectAiGitInitRollback', input),
  rollbackAiGitInit: (input) => ipcRenderer.invoke('taskConsole:rollbackAiGitInit', input)
}
