import type { DevelopmentCommandApp } from './components/StartDevelopment'

export interface ProjectConfig {
    name?: string
    description?: string
    urls?: {
        [key: string]: string
    }
    dynamicUrlElements?: { key: string; value: string }[]
    developmentCommand?: {
        apps?: DevelopmentCommandApp[]
        urls?: string[]
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isString(value: unknown): value is string {
    return typeof value === 'string'
}

/**
 * Keeps only the values with the expected type: the file is edited by hand,
 * and a mistake in one repository must not affect the others.
 */
export function normalizeProjectConfig(config: unknown): ProjectConfig {
    if (!isRecord(config)) {
        return {}
    }

    const normalized: ProjectConfig = {}

    if (isString(config.name)) normalized.name = config.name
    if (isString(config.description)) normalized.description = config.description

    if (isRecord(config.urls)) {
        normalized.urls = Object.fromEntries(Object.entries(config.urls).filter((entry): entry is [string, string] => isString(entry[1])))
    }

    if (Array.isArray(config.dynamicUrlElements)) {
        normalized.dynamicUrlElements = config.dynamicUrlElements.filter((element) => isRecord(element) && isString(element.key) && ['string', 'number'].includes(typeof element.value)).map((element) => ({ key: element.key, value: String(element.value) }))
    }

    if (isRecord(config.developmentCommand)) {
        const { apps, urls } = config.developmentCommand
        normalized.developmentCommand = {
            ...(Array.isArray(apps) && { apps: apps.filter(isString) as DevelopmentCommandApp[] }),
            ...(Array.isArray(urls) && { urls: urls.filter(isString) }),
        }
    }

    return normalized
}

export function parseProjectConfig(content: string | null, configPath: string): ProjectConfig {
    if (content === null) {
        return {}
    }

    try {
        return normalizeProjectConfig(JSON.parse(content))
    } catch (error) {
        console.error(`Failed to parse project config ${configPath}:`, error)
        return {}
    }
}
