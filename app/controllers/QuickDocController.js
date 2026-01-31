import {
    Octokit
} from "@octokit/rest";

// Custom exception class
export class Exception extends Error {
    constructor(status, code, message, title) {
        super(message);
        this.status = status;
        this.code = code;
        this.title = title;
    }
}

export class QuickDocsController {
    constructor() {
        // Any initialization if needed
    }

    async handleGenerateDocs(request, env) {
        try {
            const post = await request.json();
            const token = env.AUTH_GITHUB_TOKEN;
            console.log(token);
            const octokit = new Octokit({
                auth: token,
                userAgent: "QuickDocs-App",
            });

            // Validate GitHub URL
            const githubRegex = /^https:\/\/github\.com\/([^\/]+)\/([^\/]+)(\/)?$/;
            const match = post.repoUrl.match(githubRegex);
            if (!match) {
                throw new Exception(
                    400,
                    "INVALID_GITHUB_URL",
                    "Please provide a valid GitHub repository URL (format: https://github.com/username/repository)",
                    "Invalid GitHub URL"
                );
            }

            const [_, owner, repo] = match;
            const branch = post.branch || "main";

            // Fetch repo info
            const repoInfo = await this.fetchGitHubRepoInfo(octokit, owner, repo);
            const contents = await this.fetchRepoContents(octokit, owner, repo, branch);
            const packageJson = await this.fetchPackageJson(octokit, owner, repo, branch);

            // Run AI analysis
            const analysis = await this.analyzeWithCloudflareAI({
                repoInfo,
                contents,
                packageJson,
                owner,
                repo
            });

            // Set email based on environment
            const environ = env.APP_ENV || "development";
            analysis.rawData.repoInfo.email = environ === "production" ?
                post.owner_email :
                env.TEST_EMAIL_ADDRESS;

            // Generate docs
            const result = await this.generateDocsWithAI(analysis);

            if (result?.status === "error") {
                throw new Exception(
                    400,
                    "DOCUMENT_GENERATION_FAILED",
                    "An error occurred while trying to submit your request. Please try again later.",
                    "Server Error"
                );
            }

            return new Response(JSON.stringify({
                status: "success",
                message: "Documentation generated successfully with AI",
                data: result
            }), {
                status: 200,
                headers: {
                    "Content-Type": "application/json"
                }
            });

        } catch (error) {
            console.error("QuickDocs Generation Error:", error.message);
            return this.handleError(error);
        }
    }

    async fetchGitHubRepoInfo(octokit, owner, repo) {
        try {
            const {
                data
            } = await octokit.repos.get({
                owner,
                repo
            });
            return {
                name: data.name,
                fullName: data.full_name,
                description: data.description,
                language: data.language,
                stars: data.stargazers_count,
                forks: data.forks_count,
                license: data.license?.name,
                createdAt: data.created_at,
                updatedAt: data.updated_at,
                topics: data.topics || [],
                homepage: data.homepage,
                defaultBranch: data.default_branch,
            };
        } catch (error) {
            if (error.status === 404) {
                throw new Exception(404, "REPO_NOT_FOUND", "Repository not found", "Not Found");
            }
            throw new Exception(
                error.status || 500,
                "REPO_INFO_FETCH_FAILED",
                `Failed to fetch repository info: ${error.message}`,
                "Repository Info Error"
            );
        }
    }

    async fetchRepoContents(octokit, owner, repo, branch, path = "") {
        try {
            const {
                data
            } = await octokit.git.getTree({
                owner,
                repo,
                tree_sha: branch,
                recursive: "true",
            });

            let files = data.tree.filter(item => item.type === "blob");
            if (path) files = files.filter(file => file.path.startsWith(path));

            files = files.slice(0, 50); // Limit to first 50 files

            return files.map(file => ({
                name: file.path.split("/").pop(),
                path: file.path,
                type: "file",
                size: file.size,
                url: `https://github.com/${owner}/${repo}/blob/${branch}/${file.path}`,
            }));
        } catch (error) {
            console.error("Error fetching repo tree:", error.message);
            return [];
        }
    }

    async fetchPackageJson(octokit, owner, repo, branch) {
        try {
            const res = await octokit.repos.getContent({
                owner,
                repo,
                path: "package.json",
                ref: branch,
            });

            if (Array.isArray(res.data)) return null;
            const content = Buffer.from(res.data.content, "base64").toString("utf8");
            return JSON.parse(content);
        } catch (error) {
            return null;
        }
    }

    async analyzeWithCloudflareAI({
        repoInfo,
        contents,
        packageJson,
        owner,
        repo
    }) {
        const context = {
            repository: {
                name: repoInfo.name,
                description: repoInfo.description,
                language: repoInfo.language,
                license: repoInfo.license,
                topics: repoInfo.topics
            },
            structure: {
                totalFiles: contents.length,
                fileTypes: this.extractFileTypes(contents),
                hasTests: this.hasTestFiles(contents),
                hasConfigFiles: this.hasConfigFiles(contents)
            },
            dependencies: packageJson ? {
                production: Object.keys(packageJson.dependencies || {}),
                development: Object.keys(packageJson.devDependencies || {}),
                scripts: packageJson.scripts || {}
            } : null,
            metadata: {
                stars: repoInfo.stars,
                forks: repoInfo.forks,
                createdAt: repoInfo.createdAt,
                updatedAt: repoInfo.updatedAt
            }
        };

        try {
            const endpoint = "/doc/analyze/worker";
            const aiResponse = await this.callCloudflareAI(JSON.stringify({
                task: "analysis",
                prompt: `Analyze this GitHub repository and provide insights for documentation.
                Repository: ${owner}/${repo}
                Description: ${repoInfo.description || 'No description'}
                Language: ${repoInfo.language || 'Not specified'}
                Files structure: ${JSON.stringify(context.structure.fileTypes)}
                ${packageJson ? `Dependencies: ${JSON.stringify(context.dependencies)}` : 'No package.json found'}
                Provide analysis in this format:
                1. Project Type
                2. Key Features
                3. Tech Stack Analysis
                4. Complexity Level
                5. Suggested Documentation Structure`
            }));

            return {
                summary: context,
                aiAnalysis: aiResponse,
                rawData: {
                    repoInfo,
                    contentsSample: contents.slice(0, 20),
                    packageJson
                }
            };
        } catch (error) {
            console.error("AI Analysis Error:", error.message);
            return {
                summary: context,
                aiAnalysis: "AI analysis unavailable. Using basic template.",
                rawData: {
                    repoInfo
                }
            };
        }
    }

    async generateDocsWithAI(analysis) {
        try {
            // Build payload for the AI model
            const payload = {
                task: "generate",
                input: analysis,
                timestamp: Date.now()
            };

            const taskKey = `quickdocs:generate:${payload.timestamp}`;

            await AI_MODEL_KV.put(taskKey, JSON.stringify(payload), {
                expirationTtl: 300
            });

            const result = await AI_MODEL_KV.get(taskKey, {
                type: "json"
            });

            if (!result) {
                throw new Error("AI model failed to generate documentation");
            }

            return result.response || {
                status: "success",
                task: "generate",
                documentation: `Simulated documentation for repository: ${analysis.rawData.repoInfo.fullName}`
            };

        } catch (error) {
            console.error("generateDocsWithAI error:", error.message);
            throw error;
        }
    }

    extractFileTypes(contents) {
        const types = {};
        contents.forEach(file => {
            const ext = file.name.split(".").pop() || "unknown";
            types[ext] = (types[ext] || 0) + 1;
        });
        return types;
    }

    hasTestFiles(contents) {
        return contents.some(file => /test/i.test(file.path));
    }

    hasConfigFiles(contents) {
        return contents.some(file => /config|\.env|settings/i.test(file.path));
    }

    async callCloudflareAI(payload, env) {
        try { 
            const data = typeof payload === "string" ? JSON.parse(payload) : payload; 
            const response = await env.AI_MODEL.generate({
                model: "en.KV",
                prompt: data.prompt,
                max_output_tokens: 800
            });
            
            return {
                status: "success",
                task: data.task,
                output: response.output_text || "No output from model"
            };

        } catch (error) {
            console.error("callCloudflareAI error:", error.message);
            throw new Error(`AI model processing failed: ${error.message}`);
        }
    }


    handleError(error) {
        if (error.status === 404) {
            return new Response(JSON.stringify({
                status: "error",
                code: "REPO_NOT_FOUND",
                message: "Repository not found or is private",
                title: "Repository Not Found"
            }), {
                status: 404,
                headers: {
                    "Content-Type": "application/json"
                }
            });
        }

        if (error.status === 403) {
            return new Response(JSON.stringify({
                status: "error",
                code: "RATE_LIMITED",
                message: "GitHub API rate limit exceeded. Please try again later.",
                title: "Rate Limited"
            }), {
                status: 429,
                headers: {
                    "Content-Type": "application/json"
                }
            });
        }

        if (error instanceof Exception) {
            return new Response(JSON.stringify({
                status: "error",
                code: error.code || "INTERNAL_SERVER_ERROR",
                message: error.message || "Something went wrong",
                title: error.title || "Unexpected Error"
            }), {
                status: error.status || 500,
                headers: {
                    "Content-Type": "application/json"
                }
            });
        }

        return new Response(JSON.stringify({
            status: "error",
            code: "GENERATION_ERROR",
            message: "Failed to generate documentation. Please check the repository URL and try again.",
            title: "Generation Error"
        }), {
            status: 500,
            headers: {
                "Content-Type": "application/json"
            }
        });
    }
}