const readline = require('readline');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const lectures = JSON.parse(fs.readFileSync(path.join(__dirname, 'lectures.json'), 'utf8'));

function textResult(id, text, isError){
    return{
        jsonrpc: '2.0',
        id: id,
        result: {content: [{type: "text", text: text}], "isError": isError }};
}

let sessionsService = null;
async function getSessionsService() {
    if (!sessionsService) {
        sessionsService = await import(pathToFileURL(path.join(__dirname, '../src/services/sessions.js')).href);
    }
    return sessionsService;
}

const tools = [
    {
        name: 'find_lecture',
        description: 'Look up one course lecture by its number (1 to 12). Use it when someone asks what a particular lecture covers. Returns the lecture title and its topics as one line of text.',
        inputSchema: {
            type: 'object',
            properties: { number: { type: 'integer', description: 'Lecture number, 1 to 12' } },
            required: ['number'],
        },
    },
    {
        name: 'count_lectures',
        description: 'Counts the total number of lectures available. Use when someone wants to know how many lectures are there in total. Returns an integer for the total number of lectures',
        inputSchema: {type: 'object', properties: {}},
    },
    {
        name: 'list_upcoming_sessions',
        description: 'Returns published club sessions for a requested week including dates, times, locations and available places. Callable by students and club owners.',
        inputSchema: {
            type: 'object',
            properties: { week: { type: 'string', description: 'Monday date YYYY-MM-DD' } },
        },
    },
    {
        name: 'list_my_registrations',
        description: 'Returns the authenticated student registered sessions including dates, times and locations. Callable by students only.',
        inputSchema: { type: 'object', properties: {} },
    },
    {
        name: 'list_club_registrations',
        description: 'Returns registered students and study levels for sessions belonging to the club owner. Callable by club owners only.',
        inputSchema: { type: 'object', properties: {} },
    }
];

function send(reply){
    process.stdout.write(JSON.stringify(reply) + '\n');
};

async function handle(msg){
    switch(msg.method){
        case 'initialize':
            return {
                jsonrpc: '2.0',
                id: msg.id,
                    result:{
                        protocolVersion: msg.params.protocolVersion,
                        capabilities:{"tools": {}},
                        serverInfo: {name: 'myMcpServer', version: '0.0.1'}
                    },
            };
        case 'notifications/initialized':
            return null;
        case 'tools/list':
            return {jsonrpc: '2.0', id: msg.id, result: {tools: tools}};
        case 'tools/call':
            const name = msg.params.name;
            const args = msg.params.arguments || {};
            if(name === 'find_lecture'){
                const lecture = lectures.find((l) => l.number === args.number);
                if(!lecture){
                    return textResult(msg.id, 'Lecture not found: ' + args.number + '. The course has lectures 1 to 12.', true);
                }
                return textResult(msg.id, 'Lecture ' + lecture.number + ': ' + lecture.title + '. Topics: ' + lecture.topics, false);
            }
            if(name === 'count_lectures'){
                return textResult(msg.id, 'Total lectures: ' + lectures.length, false);
            }
            if(name === 'list_upcoming_sessions' || name === 'list_my_registrations' || name === 'list_club_registrations'){
                try {
                    const svc = await getSessionsService();
                    const caller = await svc.resolveCaller(process.env.MCP_USER_EMAIL);
                    if(name === 'list_upcoming_sessions'){
                        const res = await svc.listUpcomingSessions(caller, args.week);
                        return textResult(msg.id, JSON.stringify(res), false);
                    }
                    if(name === 'list_my_registrations'){
                        const res = await svc.listMyRegistrations(caller);
                        return textResult(msg.id, JSON.stringify(res), false);
                    }
                    if(name === 'list_club_registrations'){
                        const res = await svc.listClubRegistrations(caller);
                        return textResult(msg.id, JSON.stringify(res), false);
                    }
                } catch(err) {
                    if(err.name === 'NotFound' || err.name === 'NotAllowed' || err.name === 'Validation'){
                        return textResult(msg.id, err.message, true);
                    }
                    return textResult(msg.id, 'Internal error', true);
                }
            }
            return {jsonrpc: '2.0', id: msg.id, error: {code: -32602, message: 'Unknown tool: ' + name}};
        default:
            if(msg.id !== undefined){
                return {jsonrpc: '2.0', id: msg.id, error: {code: -32601, message: 'Unknown method: ' + msg.method}};
            }
            return null;
    }
}

const rl = readline.createInterface({input:process.stdin});
let queue = Promise.resolve();

rl.on('line', (line) =>{
    queue = queue.then(async () => {
        console.error('got: ' + line);
        try {
            const msg = JSON.parse(line);
            const reply = await handle(msg);
            if(reply) send(reply);
        } catch(err) {
            console.error('parse error: ' + err.message);
        }
    });
});
