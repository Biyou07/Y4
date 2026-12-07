import datetime
import hashlib
import json
from flask import Flask
import re 

class Blockchain:

    def __init__(self):
        self.chain = []
        self.block = self.create_block( 1, '0')

    def create_block(self, proof, previous_hash):
        new_block ={
            "index" : len(self.chain),
            "timestamp" : str(datetime.datetime.now()),
            "proof" : proof,
            "previous_hash" : previous_hash
        }
        self.chain.append(new_block)
        return new_block

    def print_previous_block(self):
        return self.chain[-1]

    def proof_of_work(self, previous_proof):
        d = 1 # difficulty
        new_proof = 1
        valid_proof = False 
        while not valid_proof :
            combined = str(previous_proof) + str(new_proof)
            combined_hash = hashlib.sha256(combined.encode()).hexdigest()
            if combined_hash.startswith("0" * d) :
                valid_proof = True
                return new_proof,valid_proof
            new_proof += 1 
        return new_proof,valid_proof

    def hash(self, block):
        block_json= json.dumps(block)
        block_bytes = block_json.encode()
        hash = hashlib.sha256(block_bytes)
        return hash.hexdigest()

    def chain_valid(self, chain ):
        genesis_block = { 
            "index" : 0,
            "timestamp" : chain[0]["timestamp"],
            "proof" : 1,
            "previous_hash" : '0'

        }
        if chain[0] != genesis_block:
            print (chain[0],genesis_block )
            return False
        
        print (chain)
        for  i in range (0,len(chain)- 1):
            if chain[i+1]["previous_hash"] != blockchain.hash(chain[i]) :
                return False
            proof = (hashlib.sha256((str(self.proof_of_work(chain[i]["proof"])[0]) + str(self.proof_of_work(chain[i+1]["proof"])[0])).encode()).hexdigest()) 
            if not proof.startswith("0" * 1) :
                return False
        return True

app = Flask(__name__)

blockchain = Blockchain()

@app.route("/mine_block", methods=['GET'])
def mine_block():
    previous_block = blockchain.chain[-1]
    previous_proof = previous_block["proof"]
    new_proof, _ = blockchain.proof_of_work(previous_proof)
    previous_hash = blockchain.hash(previous_block)
    blockchain.create_block(new_proof, previous_hash)
    response = { "message" : 'A block has been mined', **(blockchain.chain[-1])}
    response = json.dumps(response)
    print(response)
    return response, 200

@app.route("/get_chain", methods=['GET'])
def display_chain():
    json_chain = json.dumps(blockchain.chain)
    response =f"length of chain is {len(blockchain.chain)}{json_chain}"
    return response, 200

@app.route("/valid", methods=['GET'])
def valid():
    valid = blockchain.chain_valid(blockchain.chain)

    if valid :
        return '{"message" : the block chain is valid }', 200
    else :
        return '{"message" : the block chain is not valid }', 200

if __name__ == "__main__":
    app.run('127.0.0.1', 5000)




            



        



    
     



