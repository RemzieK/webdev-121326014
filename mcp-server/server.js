const readline = require('readline');
const fs = require('fs');
const path = require('path');

const lectures = JSON.parse(fs.readFileSync(path.join(__dirname, 'lectures.json'), 'utf8'));

function textResult(id, text, isError){
    return{
        jsonrpc: '2.0',
        id: id,
        result: {content: [{type: "text", text: text}], "isError": isError }};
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
    }
];

function send(reply){
    process.stdout.write(JSON.stringify(reply) + '\n');
};

function handle(msg){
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
            return {jsonrpc: '2.0', id: msg.id, error: {code: -32602, message: 'Unknown tool: ' + name}};
        default:
            if(msg.id !== undefined){
                return {jsonrpc: '2.0', id: msg.id, error: {code: -32601, message: 'Unknown method: ' + msg.method}};
            }
            return null;
    }
}

const rl = readline.createInterface({input:process.stdin});

rl.on('line', (line) =>{
    console.error('got: ' + line);
    const reply = handle(JSON.parse(line));
    if(reply) send(reply);
});