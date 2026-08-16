export const storage = {
    async getUserDataPath(): Promise<string> {
        if (window.electronAPI) {
            return await window.electronAPI.getUserDataPath();
        }
        return '';
    },

    async read<T>(key: string): Promise<T | null> {
        if (window.electronAPI) {
            try {
                const userDataPath = await this.getUserDataPath();
                // Windows path separator handling is done by Electron/Node usually, but '/' works in many cases.
                // Better to rely on the backend to handle paths if possible, but here we construct string.
                // In main.ts we used path.dirname, so passing a full path is expected.
                // Actually, let's fix the path separator issue by just sending the filename? 
                // No, the main.ts expects a path.
                // Let's assume standard forward slash works or use backslash if on Windows.
                // But we don't know OS here easily without asking Electron.
                // Actually, simplest is to let main.ts handle the joining if we change the API.
                // But I already deployed the API to take a path.
                // Let's try to just send the filename and let main.ts join it? 
                // No, I can't change main.ts easily again without another round.
                // I'll try to use a relative path logic or just use '/' which often works.
                // Wait, I can just use the path string returned by getUserDataPath.
                const sep = userDataPath.includes('\\') ? '\\' : '/';
                const fullPath = `${userDataPath}${sep}${key}.json`;
                
                const result = await window.electronAPI.readFile(fullPath);
                if (result.success && result.data) {
                    return JSON.parse(result.data);
                }
                return null;
            } catch (e) {
                console.error(`Failed to read ${key} from file`, e);
                return null;
            }
        } else {
            const data = localStorage.getItem(key);
            return data ? JSON.parse(data) : null;
        }
    },

    async write<T>(key: string, data: T): Promise<void> {
        if (window.electronAPI) {
            try {
                const userDataPath = await this.getUserDataPath();
                const sep = userDataPath.includes('\\') ? '\\' : '/';
                const fullPath = `${userDataPath}${sep}${key}.json`;
                
                await window.electronAPI.writeFile(fullPath, JSON.stringify(data, null, 2));
            } catch (e) {
                console.error(`Failed to write ${key} to file`, e);
            }
        } else {
            localStorage.setItem(key, JSON.stringify(data));
        }
    }
};
