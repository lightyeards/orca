import { expect, it } from 'vitest'
import {
  supportedTaskConsoleEffort,
  taskConsoleModelEfforts,
  taskConsoleProviderEfforts
} from './task-console-effort-catalog'

it('only stores an effort advertised for the chosen model, including exact provider IDs', () => {
  const models = [
    { id: 'a', label: 'A', isDefault: true, efforts: [{ value: 'xhigh', label: 'Extra high' }] },
    { id: 'b', label: 'B', isDefault: false, efforts: [{ value: 'custom', label: 'Custom' }] },
    {
      id: 'unknown-variant',
      label: 'Unknown',
      isDefault: false,
      effortsKnown: false as const,
      efforts: [{ value: 'max', label: 'Max' }]
    }
  ]
  expect(supportedTaskConsoleEffort('max', taskConsoleModelEfforts(models, 'a'))).toBe('')
  expect(supportedTaskConsoleEffort('xhigh', taskConsoleModelEfforts(models, ''))).toBe('xhigh')
  expect(supportedTaskConsoleEffort('custom', taskConsoleModelEfforts(models, 'b'))).toBe('custom')
  expect(taskConsoleModelEfforts(models, 'unknown-variant')).toEqual([])
  expect(taskConsoleModelEfforts(models, 'not-listed')).toEqual([])
  expect(
    taskConsoleProviderEfforts(
      {
        id: 'dsh',
        name: 'DSH',
        models: ['a'],
        defaultModel: 'a',
        modelEfforts: { a: ['default', 'off', 'max'] }
      },
      ''
    )
  ).toEqual([
    { value: 'off', label: 'off' },
    { value: 'max', label: 'max' }
  ])
})
