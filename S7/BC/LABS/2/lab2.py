 
import hashlib 
import json 
 
def sha256(data): 
    """Returns the SHA-256 hash of the given data.""" 
    return hashlib.sha256(data.encode('utf-8')).hexdigest()

def build_merkle_tree(transactions): 
    """Builds the Merkle tree and returns the Merkle root.""" 
    if not len(transactions)% 2 == 0:
        transactions.append(transactions[-1])
    
    leaves = [transactions]
    for i in range(0,len(transactions)- 1) : 
        level = []
        hash = sha256(str(transactions[i])+str(transactions[i+1]))
        level.append(hash)
        i = i + 1 
        
        
          
    
   return leaves[0] 