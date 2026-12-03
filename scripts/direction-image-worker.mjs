import { resolve } from 'node:path'
import { runDirectionImageJob } from '../server/direction-image-runner.mjs'

const directory = resolve(process.argv[2])
try {
  await runDirectionImageJob(directory, (event) => {
    process.stdout.write(JSON.stringify(event) + '\n')
  })
} catch {
  process.exitCode = 1
}
